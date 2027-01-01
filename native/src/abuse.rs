//! Short-lived abuse protection. No gameplay data, persistent account ban or
//! fingerprinting. Request bursts are tolerated; sustained polling is not.
use std::{collections::HashMap, net::{IpAddr, SocketAddr}};
use axum::http::HeaderMap;

const RETENTION_MS: u64 = 120_000;
const MAX_KEYS: usize = 4096;
const BLOCK_MS: u64 = 60_000;
#[derive(Clone, Copy)]
pub struct Policy { pub burst: f64, pub per_second: f64 }
pub const SESSION_POLL: Policy = Policy { burst: 32.0, per_second: 4.0 };
// Shared connections/NAT can represent several independent players. Only
// extreme aggregate traffic gets a peer-level cooldown.
pub const IP_API: Policy = Policy { burst: 180.0, per_second: 60.0 };
#[derive(Clone, Copy)]
struct Budget { credit: f64, updated: u64, strikes: u8, strike_until: u64, blocked_until: u64 }
#[derive(Default)]
pub struct Guard { entries: HashMap<String, Budget> }
impl Guard {
    pub fn prune(&mut self, now: u64) {
        self.entries.retain(|_, b| now < b.blocked_until || now.saturating_sub(b.updated) < RETENTION_MS);
    }
    pub fn blocked(&self, key: &str, now: u64) -> Option<u64> {
        self.entries.get(key).and_then(|b| (b.blocked_until > now).then(|| (b.blocked_until - now).div_ceil(1000)))
    }
    pub fn remove(&mut self, key: &str) { self.entries.remove(key); }
    pub fn check(&mut self, key: &str, now: u64, policy: Policy) -> Result<(), u64> {
        if let Some(wait) = self.blocked(key, now) { return Err(wait); }
        if !self.entries.contains_key(key) && self.entries.len() >= MAX_KEYS {
            self.prune(now);
            if self.entries.len() >= MAX_KEYS { return Err(2); }
        }
        let b = self.entries.entry(key.to_owned()).or_insert(Budget {
            credit: policy.burst, updated: now, strikes: 0, strike_until: 0, blocked_until: 0
        });
        if b.blocked_until != 0 {
            *b = Budget { credit: policy.burst, updated: now, strikes: 0, strike_until: 0, blocked_until: 0 };
        }
        b.credit = (b.credit + now.saturating_sub(b.updated) as f64 * policy.per_second / 1000.0).min(policy.burst);
        b.updated = now;
        if now >= b.strike_until { b.strikes = 0; }
        if b.credit >= 1.0 { b.credit -= 1.0; return Ok(()); }
        if b.strikes == 0 { b.strike_until = now.saturating_add(10_000); }
        b.strikes += 1;
        if b.strikes >= 3 {
            b.blocked_until = now.saturating_add(BLOCK_MS);
            return Err(BLOCK_MS / 1000);
        }
        Err(1)
    }
}
// Never trust arbitrary X-Forwarded-For or client-supplied Cloudflare headers.
// The origin has to be explicitly configured to trust ONLY its loopback
// Cloudflare tunnel (not a publicly reachable reverse proxy).
pub fn peer_ip(peer: SocketAddr, headers: &HeaderMap, trust_cf: bool) -> Option<IpAddr> {
    let ip = peer.ip();
    if ip.is_loopback() {
        if trust_cf {
            return headers.get("cf-connecting-ip").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok());
        }
        return None;
    }
    Some(ip)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ordinary_poll_and_burst_then_temporary_block_without_extending() {
        let mut g = Guard::default();
        for t in 0..120u64 { assert!(g.check("normal", t*650, SESSION_POLL).is_ok()); }
        for _ in 0..32 { assert!(g.check("abuser", 80_000, SESSION_POLL).is_ok()); }
        assert_eq!(g.check("abuser",80_000,SESSION_POLL),Err(1));
        assert_eq!(g.check("abuser",80_000,SESSION_POLL),Err(1));
        assert_eq!(g.check("abuser",80_000,SESSION_POLL),Err(60));
        assert_eq!(g.check("abuser",110_000,SESSION_POLL),Err(30));
        assert!(g.check("normal",110_000,SESSION_POLL).is_ok());
        assert!(g.check("abuser",140_000,SESSION_POLL).is_ok());
        g.prune(261_000); assert!(g.entries.is_empty());
    }
    #[test]
    fn forged_forwarding_headers_do_not_ban_other_addresses() {
        let mut h=HeaderMap::new();h.insert("cf-connecting-ip","203.0.113.19".parse().unwrap());
        h.insert("x-forwarded-for","203.0.113.20".parse().unwrap());
        assert_eq!(peer_ip("127.0.0.1:456".parse().unwrap(),&h,false),None);
        assert_eq!(peer_ip("127.0.0.1:456".parse().unwrap(),&h,true),Some("203.0.113.19".parse().unwrap()));
        assert_eq!(peer_ip("192.0.2.7:456".parse().unwrap(),&h,true),Some("192.0.2.7".parse().unwrap()));
    }
}
