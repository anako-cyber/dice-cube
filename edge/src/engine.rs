use rand::{rngs::OsRng, seq::SliceRandom, Rng};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet, VecDeque};
#[cfg(not(target_arch = "wasm32"))]
use std::time::{SystemTime, UNIX_EPOCH};
pub const ITEMS: [&str; 16] = [
    "friendly-fire",
    "shield",
    "shield-trap",
    "swap-place",
    "teleport",
    "freeze",
    "break-ladders",
    "gravity",
    "reverse-dice",
    "double-dice",
    "land-mine",
    "dash",
    "anchor",
    "lucky-charm",
    "heavy-dice",
    "cleanse",
];
const WEIGHTS: [u32; 16] = [6, 8, 7, 5, 6, 8, 6, 7, 7, 6, 7, 6, 4, 6, 6, 5];
pub const COLORS: [&str; 6] = [
    "#fb7185", "#60a5fa", "#34d399", "#facc15", "#a78bfa", "#22d3ee",
];
pub const SHAPES: [&str; 6] = ["circle", "diamond", "triangle", "star", "square", "hexagon"];
pub const AVATARS: [&str; 12] = [
    "🐱", "🐸", "🐻", "🦊", "🐼", "🐙", "🐯", "🐧", "🐰", "🦉", "🐨", "🦁",
];
pub fn now() -> u64 {
    now_ms() / 1000
}
pub fn now_ms() -> u64 {
    #[cfg(target_arch = "wasm32")]
    { unsafe { crate::rung_now_ms() as u64 } }
    #[cfg(not(target_arch = "wasm32"))]
    { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64 }
}
pub fn random_token() -> String {
    format!("{:032x}", OsRng.r#gen::<u128>())
}
fn rng(lo: u8, hi: u8) -> u8 {
    OsRng.gen_range(lo..=hi)
}
// The direction is chosen on use by the server, never while the item
// is held in inventory. A broad midpoint keeps the central board fair.
fn upward_chance(position: u8) -> u8 {
    match position {
        0..=10 => 90,
        11..=20 => 80,
        21..=30 => 70,
        31..=40 => 60,
        41..=59 => 50,
        60..=69 => 40,
        70..=79 => 30,
        80..=89 => 20,
        _ => 10,
    }
}

// Only the outcome of an already-drawn item is biased. The gift pool,
// weights, and fixed-duration effects are untouched.
fn favorable_outcome(position: u8, draw: u8) -> bool {
    draw < upward_chance(position)
}
fn protection_charges(position: u8, draw: u8) -> u8 {
    if favorable_outcome(position, draw) { 2 } else { 1 }
}
fn random_freeze_choice(position: u8, draw: u8) -> &'static str {
    if favorable_outcome(position, draw) { "trap" } else { "self" }
}

// Dash keeps its original range low on the board, tapering near FINISH.
fn dash_steps(position: u8) -> (u8, u8) {
    match position {
        0..=79 => (3, 8),
        80..=89 => (3, 6),
        90..=94 => (2, 4),
        _ => (1, 3),
    }
}

// Return a legal direction only. An unavailable direction never turns a
// power-up into a no-op if the other direction has a valid target.
fn biased_direction(position: u8, can_up: bool, can_down: bool, draw: u8) -> Option<bool> {
    match (can_up, can_down) {
        (true, true) => Some(draw < upward_chance(position)),
        (true, false) => Some(true),
        (false, true) => Some(false),
        (false, false) => None,
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Map {
    pub id: String,
    pub name: String,
    pub difficulty: String,
    pub theme: String,
    pub palette: Vec<String>,
    pub ladders: BTreeMap<u8, u8>,
    pub snakes: BTreeMap<u8, u8>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub starting_mines: Vec<u8>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub starting_freeze_traps: Vec<u8>,
}
pub fn maps() -> Vec<Map> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Maps {
        new_maps: Vec<Map>,
    }
    serde_json::from_str::<Maps>(include_str!("../maps.json"))
        .expect("bundled map")
        .new_maps
}
impl Map {
    pub fn validate(&self) -> Result<(), String> {
        if self.name.trim().is_empty()
            || self.name.chars().count() > 32
            || self.id.len() > 64
            || self.theme.chars().count() > 80
            || self.difficulty.len() > 20
        {
            return Err("Nama atau deskripsi map tidak valid".into());
        }
        if self.palette.len() != 3
            || self.palette.iter().any(|s| {
                s.len() != 7
                    || !s.starts_with('#')
                    || !s[1..].bytes().all(|b| b.is_ascii_hexdigit())
            })
        {
            return Err("Palet map tidak valid".into());
        }
        if self.ladders.len() > 20 || self.snakes.len() > 20 {
            return Err("Maksimal 20 ular dan 20 tangga".into());
        }
        for (&a, &b) in &self.ladders {
            if a == 0 || a >= b || b > 100 || self.snakes.contains_key(&a) {
                return Err(format!("Tangga {a}>{b} tidak valid atau petak ganda"));
            }
        }
        for (&a, &b) in &self.snakes {
            if b == 0 || a <= b || a >= 100 {
                return Err(format!("Ular {a}>{b} tidak valid"));
            }
        }
        let mut hazards = HashSet::new();
        if self.starting_mines.len() > 10
            || self.starting_freeze_traps.len() > 5
            || self
                .starting_mines
                .iter()
                .chain(self.starting_freeze_traps.iter())
                .any(|p| {
                    !(2..=98).contains(p)
                        || !hazards.insert(*p)
                        || self.ladders.contains_key(p)
                        || self.snakes.contains_key(p)
                        || self.ladders.values().any(|q| q == p)
                        || self.snakes.values().any(|q| q == p)
                })
        {
            return Err("Posisi jebakan awal tidak valid".into());
        }
        let mut resolved = [0u8; 101];
        for start in 0..=100u8 {
            let mut p = start;
            let mut seen = HashSet::new();
            while let Some(next) = self.ladders.get(&p).or_else(|| self.snakes.get(&p)) {
                if !seen.insert(p) {
                    return Err("Map mengandung siklus".into());
                }
                p = *next;
            }
            resolved[start as usize] = p;
        }
        let mut reachable = [false; 101];
        reachable[100] = true;
        loop {
            let old = reachable;
            for p in 0..100 {
                for d in 1..=6 {
                    if p + d <= 100 && old[resolved[p + d] as usize] {
                        reachable[p] = true;
                    }
                }
            }
            if reachable == old {
                break;
            }
        }
        if reachable.iter().any(|x| !*x) {
            return Err("Ada petak yang tidak dapat mencapai 100".into());
        }
        Ok(())
    }
}
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Tempo {
    #[default]
    Relaxed,
    Normal,
    Fast,
}
impl Tempo {
    pub fn turn_seconds(self, bot: bool) -> u64 {
        match (self, bot) {
            (Self::Relaxed, true) => 2,
            (Self::Normal, true) => 1,
            (Self::Fast, true) => 1,
            (Self::Relaxed, false) => 30,
            (Self::Normal, false) => 30,
            (Self::Fast, false) => 30,
        }
    }
    pub fn decision_seconds(self) -> u64 {
        match self {
            Self::Relaxed => 28,
            Self::Normal => 20,
            Self::Fast => 15,
        }
    }
}
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TurnOrder {
    #[default]
    Random,
    Join,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub mode: String,
    pub max_players: u8,
    pub hardcore: bool,
    pub tactical_inventory: bool,
    pub bomb_landing: bool,
    pub bomb_landing_limit: u8,
    pub bots: u8,
    #[serde(default)]
    pub tempo: Tempo,
    #[serde(default)]
    pub turn_order: TurnOrder,
}
impl Settings {
    pub fn validate(&self) -> Result<(), String> {
        if !["classic", "powerups"].contains(&self.mode.as_str())
            || !(2..=6).contains(&self.max_players)
            || self.bots >= self.max_players
            || !(1..=100).contains(&self.bomb_landing_limit)
        {
            return Err("Pengaturan room tidak valid".into());
        }
        if self.mode == "classic" && (self.tactical_inventory || self.bomb_landing) {
            return Err("Classic hanya memiliki Hardcore".into());
        }
        Ok(())
    }
    pub fn power(&self) -> bool {
        self.mode == "powerups"
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Profile {
    pub nickname: String,
    pub avatar: String,
    pub color: String,
    pub shape: String,
}
impl Profile {
    pub fn validate(&mut self) -> Result<(), String> {
        self.nickname = self.nickname.trim().to_string();
        self.color = self.color.to_ascii_lowercase();
        if self.nickname.is_empty()
            || self.nickname.chars().count() > 20
            || self.nickname.chars().any(|c| c.is_control())
            || !AVATARS.contains(&self.avatar.as_str())
            || self.color.len() != 7
            || !self.color.starts_with('#')
            || !self.color[1..].bytes().all(|b| b.is_ascii_hexdigit())
            || !SHAPES.contains(&self.shape.as_str())
        {
            return Err("Profil tidak valid".into());
        }
        Ok(())
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: String,
    pub profile: Profile,
    pub bot: bool,
    pub ready: bool,
    pub position: u8,
    pub locked: bool,
    pub winner: bool,
    pub forfeited: bool,
    #[serde(default)]
    pub departed: bool,
    #[serde(default)]
    pub continuing: bool,
    #[serde(default)]
    pub wins: u32,
    #[serde(default)]
    pub join_order: u64,
    pub inventory: Vec<String>,
    // Invalid automatic/overflow mine rewards wait for a valid personal turn.
    #[serde(default)]
    deferred_mines: u32,
    pub shield: u8,
    pub trap_shield: u8,
    pub reverse: u8,
    pub break_ladder: u8,
    pub freeze: u8,
    pub extra: u8,
    #[serde(default)]
    pub extra_next: u8,
    // The awarded bonus is now playable (or in flight), not merely reserved.
    #[serde(default)]
    pub extra_ready: bool,
    pub anchor: bool,
    pub charm: u8,
    pub heavy: u8,
    // Presentation-only: one start notice for each uninterrupted roll effect.
    #[serde(default)]
    reverse_notice_pending: bool,
    #[serde(default)]
    heavy_notice_pending: bool,
    #[serde(default)]
    pub lucky_chance: f64,
    pub rolls: u32,
    pub turns: u32,
    pub boxes: u32,
    pub used: u32,
    pub snakes: u32,
    pub ladders: u32,
    pub traps: u32,
    pub skipped: u32,
    #[serde(default)]
    pub token: String,
    #[serde(default)]
    pub browser_id: String,
    #[serde(default)]
    pub last_seen: u64,
    #[serde(default)]
    pub missed_turns: u8,
    #[serde(default)]
    pub anchor_birth: u32,
    #[serde(default)]
    pub action_ids: VecDeque<String>,
    #[serde(default)]
    pub chat_action_ids: VecDeque<String>,
    #[serde(default)]
    pub action_receipt: Option<RewardReceipt>,
    #[serde(default)]
    pub rate: VecDeque<u64>,
    #[serde(default)]
    pub chat_rate: VecDeque<u64>,
}
impl Player {
    pub fn new(profile: Profile, bot: bool) -> Self {
        Self {
            id: random_token()[..12].into(),
            profile,
            bot,
            ready: bot,
            position: 0,
            locked: false,
            winner: false,
            forfeited: false,
            departed: false,
            continuing: false,
            wins: 0,
            join_order: 0,
            inventory: vec![],
            deferred_mines: 0,
            shield: 0,
            trap_shield: 0,
            reverse: 0,
            break_ladder: 0,
            freeze: 0,
            extra: 0,
            extra_next: 0,
            extra_ready: false,
            anchor: false,
            charm: 0,
            heavy: 0,
            reverse_notice_pending: false,
            heavy_notice_pending: false,
            lucky_chance: 0.15,
            rolls: 0,
            turns: 0,
            boxes: 0,
            used: 0,
            snakes: 0,
            ladders: 0,
            traps: 0,
            skipped: 0,
            token: random_token(),
            browser_id: String::new(),
            last_seen: now(),
            missed_turns: 0,
            anchor_birth: 0,
            action_ids: VecDeque::new(),
            chat_action_ids: VecDeque::new(),
            action_receipt: None,
            rate: VecDeque::new(),
            chat_rate: VecDeque::new(),
        }
    }
    pub fn member(&self) -> bool {
        !self.forfeited && !self.departed
    }
    pub fn active(&self) -> bool {
        !self.winner && self.member()
    }
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Trap {
    pub owner_id: String,
    pub armed: bool,
    // Independent of the visible armed state: the placer may still be protected.
    #[serde(default)]
    pub owner_safe: bool,
    pub remaining_hits: u8,
    pub initial_hits: u8,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Chat {
    pub id: u64,
    pub sender: String,
    pub avatar: String,
    pub kind: String,
    pub text: String,
    pub media_id: Option<String>,
    pub time: u64,
}
#[derive(Clone, Debug)]
pub struct Media {
    pub mime: String,
    pub data: Vec<u8>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Movement {
    pub player_id: String,
    pub from: u8,
    pub to: u8,
    pub source: String,
}
// Server epoch schedule is shared by all viewers; it contains no secret or RNG.
const MOTION_LEAD_MS: u64 = 280;
const ROLL_LEAD_MS: u64 = 150;
const EFFECT_NOTICE_MS: u64 = 1250;
const INSTANT_EFFECT_NOTICE_MS: u64 = 520;
const INSTANT_NOTICE_ITEMS: [&str; 6] = ["friendly-fire", "swap-place", "teleport", "gravity", "dash", "cleanse"];
const MOVEMENT_SETTLE_MS: u64 = 340;
const CHAIN_LANDING_PAUSE_MS: u64 = 750;
const DICE_PORTAL_CONTACT_MS: u64 = 150;
const MINE_CONTACT_MS: u64 = 180;
const MINE_CUE_MS: u64 = 0;
const RAIL_HOP_MS: u64 = 250;
const RAIL_GAP_MS: u64 = 90;
const RAIL_LEAD_MS: u64 = 70;
const RAIL_ROTATE_MS: u64 = 220;
const TURN_ORDER_INTRO_MS: u64 = 2600;
const DOUBLE_DICE_ACTIVATION: &str = "Double Dice: kesempatan roll ekstra aktif";
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MotionTiming {
    pub start_at_ms: u64,
    pub duration_ms: u64,
    pub settle_ms: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BoardItems {
    pub boxes: Vec<u8>,
    pub bombs: BTreeMap<u8, Trap>,
    pub freeze_traps: BTreeMap<u8, Trap>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    pub seq: u64,
    pub turn: u32,
    pub text: String,
    pub positions: Vec<(String, u8)>,
    pub dice: Option<u8>,
    pub current_id: Option<String>,
    pub roll_number: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub motion: Option<MotionTiming>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub movement: Option<Movement>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub board_items: Option<BoardItems>,
    // Only public status counters, never inventory, token or pending reward.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effect_state: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effect_cue: Option<EffectCue>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectCue {
    pub player_id: String,
    pub item: String,
    pub position: u8,
    pub origin: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pending {
    pub player_id: String,
    pub item: String,
    pub kind: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub number: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RewardReceipt {
    pub outcome: String,
    pub item: String,
    pub source: String,
    pub number: u32,
    pub remaining: usize,
    pub detail: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Reward {
    player: usize,
    item: String,
    #[serde(default)]
    source: String,
    #[serde(default)]
    number: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Room {
    pub code: String,
    pub settings: Settings,
    pub map: Map,
    pub host_id: String,
    pub players: Vec<Player>,
    pub phase: String,
    pub turn: u32,
    pub roll_number: u32,
    pub friendly_fire: u8,
    pub dice: Option<u8>,
    pub bombs: BTreeMap<u8, Trap>,
    pub freeze_traps: BTreeMap<u8, Trap>,
    pub boxes: Vec<u8>,
    pub rankings: Vec<String>,
    pub forfeit_rank: Vec<String>,
    pub log: VecDeque<String>,
    pub chat: VecDeque<Chat>,
    pub pending: Option<Pending>,
    pub deadline: u64,
    #[serde(default)]
    pub motion_until_ms: u64,
    #[serde(default)]
    pub opening_until_ms: u64,
    pub version: u64,
    // Old snapshots remain valid for gameplay only if intervening updates were chat.
    #[serde(default)]
    pub gameplay_version: u64,
    pub match_id: String,
    #[serde(default)]
    pub continue_deadline: u64,
    #[serde(default)]
    pub continued_session: bool,
    #[serde(default)]
    original_host_id: String,
    #[serde(default)]
    previous_participants: HashSet<String>,
    #[serde(default)]
    pub current: usize,
    #[serde(default)]
    pub replay: Vec<Frame>,
    #[serde(default)]
    recent_frames: VecDeque<Frame>,
    #[serde(default)]
    presented_items: Option<BoardItems>,
    #[serde(skip)]
    pub media: BTreeMap<String, Media>,
    #[serde(default)]
    queue: VecDeque<Reward>,
    #[serde(default)]
    resume_roll: bool,
    #[serde(default)]
    acted: bool,
    #[serde(default)]
    action_count: u8,
    #[serde(default)]
    pub touched: u64,
}
impl Room {
    pub fn migrate_legacy(&mut self) {
        if self.gameplay_version != 0 { return; }
        self.gameplay_version = self.version;
        self.original_host_id = self.host_id.clone();
        for (index, player) in self.players.iter_mut().enumerate() {
            player.join_order = index as u64;
        }
        if let Some(pending) = &mut self.pending {
            if pending.source.is_empty() { pending.source = "Legacy".into(); }
        }
        for reward in &mut self.queue {
            if reward.source.is_empty() { reward.source = "Legacy".into(); }
        }
    }

    pub fn new(code: String, settings: Settings, map: Map, host: Player) -> Self {
        let host_id = host.id.clone();
        let mut r = Self {
            code,
            settings,
            map,
            original_host_id: host_id.clone(),
            host_id,
            players: vec![host],
            phase: "lobby".into(),
            turn: 0,
            roll_number: 0,
            friendly_fire: 0,
            dice: None,
            bombs: BTreeMap::new(),
            freeze_traps: BTreeMap::new(),
            boxes: vec![],
            rankings: vec![],
            forfeit_rank: vec![],
            log: VecDeque::new(),
            chat: VecDeque::new(),
            pending: None,
            deadline: 0,
            motion_until_ms: 0,
            opening_until_ms: 0,
            version: 1,
            gameplay_version: 1,
            match_id: random_token(),
            continue_deadline: 0,
            continued_session: false,
            previous_participants: HashSet::new(),
            current: 0,
            replay: vec![],
            recent_frames: VecDeque::with_capacity(48),
            presented_items: None,
            media: BTreeMap::new(),
            queue: VecDeque::new(),
            resume_roll: false,
            acted: false,
            action_count: 0,
            touched: now(),
        };
        for n in 0..r.settings.bots {
            let _ = r.add_bot(n + 1);
        }
        r
    }
    pub fn add_bot(&mut self, n: u8) -> Result<(), String> {
        let (color, shape) = self.available_token().ok_or("Token penuh")?;
        let mut nickname = format!("Bot {n}");
        while self
            .players
            .iter()
            .any(|p| p.profile.nickname.eq_ignore_ascii_case(&nickname))
        {
            nickname.push('_');
        }
        self.join(Player::new(
            Profile {
                nickname,
                avatar: AVATARS[(n as usize + 3) % AVATARS.len()].into(),
                color,
                shape,
            },
            true,
        ))
    }
    fn available_token(&self) -> Option<(String, String)> {
        COLORS
            .iter()
            .zip(SHAPES)
            .find(|(c, _)| {
                !self
                    .players
                    .iter()
                    .any(|p| p.member() && p.profile.color == **c)
            })
            .map(|(c, s)| (c.to_string(), s.to_string()))
    }
    pub fn human_members(&self) -> usize {
        self.players.iter().filter(|p| p.member() && !p.bot).count()
    }
    pub fn occupied(&self) -> usize {
        self.players.iter().filter(|p| p.member()).count()
    }
    pub fn admission_status(&self) -> &'static str {
        if self.phase == "game_over" {
            return "ended";
        }
        if self.occupied() >= self.settings.max_players as usize {
            return "full";
        }
        if self.players.len() >= 12 {
            return "rotation_limit";
        }
        if self.continued_session {
            let creator = self.players.iter().any(|p| {
                p.member()
                    && !p.bot
                    && p.id == self.original_host_id
                    && self.previous_participants.contains(&p.id)
            });
            let old_humans = self
                .players
                .iter()
                .filter(|p| p.member() && !p.bot && self.previous_participants.contains(&p.id))
                .count();
            if !creator || old_humans < 2 {
                return "continued";
            }
        }
        if self.phase == "lobby" {
            "lobby"
        } else {
            "playing"
        }
    }
    pub fn join(&mut self, mut player: Player) -> Result<(), String> {
        match self.admission_status() {
            "lobby" | "playing" => {}
            "rotation_limit" => {
                return Err("Batas pergantian pemain tercapai; tunggu match berikutnya".into())
            }
            "continued" => {
                return Err(
                    "Continue hanya terbuka jika creator dan dua pemain lama masih aktif".into(),
                )
            }
            _ => return Err("Room penuh atau match sudah berakhir".into()),
        }
        self.assign_profile(&mut player.profile, None)?;
        player.join_order = self.version;
        if self.phase != "lobby" {
            player.ready = true;
            player.locked = self.settings.hardcore;
        }
        let name = player.profile.nickname.clone();
        self.players.push(player);
        self.note(format!("{name} bergabung"));
        Ok(())
    }
    pub fn assign_profile(
        &self,
        profile: &mut Profile,
        except: Option<usize>,
    ) -> Result<(), String> {
        // Room-scoped display names, allocated authoritatively under the room
        // lock. Keep earlier participants' names reserved for event/replay logs.
        let name_taken = |name: &str| {
            let key = name.to_lowercase();
            self.players.iter().enumerate().any(|(i, x)| {
                Some(i) != except && x.profile.nickname.to_lowercase() == key
            })
        };
        if name_taken(&profile.nickname) {
            let base = profile.nickname.clone();
            for number in 2.. {
                let suffix = format!(" {number}");
                let prefix = base.chars().take(20 - suffix.chars().count()).collect::<String>();
                let candidate = format!("{}{suffix}", prefix.trim_end());
                if !name_taken(&candidate) {
                    profile.nickname = candidate;
                    break;
                }
            }
        }
        let taken = |c: &str| {
            self.players
                .iter()
                .enumerate()
                .any(|(i, x)| Some(i) != except && x.member() && x.profile.color == c)
        };
        if taken(&profile.color) {
            profile.color = COLORS
                .iter()
                .find(|c| !taken(c))
                .ok_or("Warna pion penuh")?
                .to_string();
        }
        Ok(())
    }
    pub fn idx(&self, id: &str) -> Option<usize> {
        self.players.iter().position(|p| p.id == id)
    }
    pub fn auth(&self, token: &str) -> Option<usize> {
        if token.len() != 32 {
            return None;
        }
        self.players
            .iter()
            .position(|p| !p.bot && !p.departed && p.token == token)
    }
    pub fn current_id(&self) -> Option<String> {
        if self.phase == "lobby" || self.phase == "game_over" {
            None
        } else {
            self.players.get(self.current).map(|p| p.id.clone())
        }
    }
    pub fn snapshot_for(&self, viewer: &str) -> serde_json::Value {
        let mut v = serde_json::to_value(self).unwrap();
        // Stored state and public snapshots are different trust boundaries.
        if let Some(obj) = v.as_object_mut() {
            for key in ["originalHostId", "previousParticipants", "current", "replay", "queue", "resumeRoll", "acted", "actionCount", "presentedItems", "touched", "recentFrames"] {
                obj.remove(key);
            }
        }
        v["serverTimeMs"] = serde_json::json!(now_ms());
        v["currentId"] = serde_json::json!(self.current_id());
        v["replayCount"] = serde_json::json!(self.replay.len());
        v["recentFrames"] = serde_json::json!(self.recent_frames);
        if let Some(p) = self.players.iter().find(|p| p.id == viewer) {
            // Only the authenticated requester receives its own acknowledgement/receipt.
            v["ackActionId"] = serde_json::json!(p.action_ids.back());
            v["ackChatId"] = serde_json::json!(p.chat_action_ids.back());
            v["ackRewardReceipt"] = serde_json::json!(p.action_receipt);
            v["deferredMineCount"] = serde_json::json!(p.deferred_mines);
        }
        if let Some(i) = self.idx(viewer).filter(|&i| self.settings.tactical_inventory && self.can_roll(i)) {
            v["inventoryUseProblems"] = serde_json::json!(self.players[i].inventory.iter()
                .map(|item| self.inventory_use_problem(i, item))
                .collect::<Vec<_>>());
        }
        if let Some(players) = v["players"].as_array_mut() {
            for p in players {
                if let Some(obj) = p.as_object_mut() {
                    for key in ["token", "browserId", "lastSeen", "missedTurns", "anchorBirth", "actionIds", "chatActionIds", "actionReceipt", "rate", "chatRate", "deferredMines", "reverseNoticePending", "heavyNoticePending", "luckyChance"] {
                        obj.remove(key);
                    }
                }
                p["inventoryCount"] =
                    serde_json::json!(p["inventory"].as_array().map(|a| a.len()).unwrap_or(0));
                if p["id"].as_str() != Some(viewer) {
                    p["inventory"] = serde_json::json!([]);
                } else if self.phase != "pre_roll"
                    || self.current_id().as_deref() != Some(viewer)
                    || self.pending.is_some()
                {
                    p["inventory"] = serde_json::json!(vec![
                        "sealed";
                        p["inventoryCount"].as_u64().unwrap_or(0)
                            as usize
                    ]);
                }
            }
        }
        if let Some(pending) = &self.pending {
            v["pending"]["item"] = serde_json::Value::Null;
            if pending.player_id == viewer {
                v["pending"]["remaining"] = serde_json::json!(self
                    .queue
                    .iter()
                    .filter(|r| self.players.get(r.player).is_some_and(|p| p.id == viewer))
                    .count());
            } else {
                v["pending"]["number"] = serde_json::Value::Null;
                v["pending"]["source"] = serde_json::Value::Null;
            }
        }
        v
    }
    pub fn note(&mut self, text: String) {
        self.record_event(text, None);
    }

    // The client gets a bounded, ordered, authoritative motion timeline.
    // It never generates or mutates gameplay state.
    fn motion_timing(&mut self, text: &str, movement: Option<&Movement>) -> Option<MotionTiming> {
        let previous = self.recent_frames.back();
        let new_roll = self.roll_number > 0
            && self.dice.is_some()
            && previous.is_none_or(|f| f.roll_number < self.roll_number);
        let lucky_check = movement.is_none() && text == "Lucky Charm: peluang hadiah diperiksa";
        let finish = movement.is_none() && text.starts_with("🏆 ") && text.contains(" finis #");
        let unusable = movement.is_none() && text.contains(" tidak berefek: ");
        let fx = movement.is_none()
            && (finish || unusable || lucky_check || text == "Swap gagal: target terlindungi Anchor" || (text.contains("Mystery Box") && text.contains("memperoleh"))
                || text.contains("Freeze Trap aktif")
                || text.starts_with("🔓")
                || text.contains("memblokir")
                || text.starts_with("Land Mine meledak")
                || text.starts_with("Friendly Fire aktif pada")
                || text.ends_with(" kehilangan satu giliran karena Freeze")
                || text == DOUBLE_DICE_ACTIVATION
                || text.starts_with("Reverse Dice aktif")
                || text.starts_with("Heavy Dice aktif")
                || text
                    .rsplit_once(" menggunakan ")
                    .is_some_and(|(_, item)| {
                        !["double-dice", "reverse-dice", "heavy-dice"].contains(&item)
                            && ITEMS.contains(&item)
                    }));
        // Hardcore waiting rail follows actual turn order, not the future
        // server snapshot. If a still-waiting actor's turn ends, reserve the
        // time for them to hop back and the others to fill the gap.
        let waiting = self.players.iter().filter(|p| p.active() && p.position == 0).count() as u64;
        let rail_turn = self.settings.hardcore && movement.is_none()
            && text.starts_with("Giliran ") && waiting > 1
            && previous.and_then(|f| f.current_id.as_ref()).is_some_and(|id| {
                id != &self.players[self.current].id
                    && self.players.iter().any(|p| &p.id == id && p.active() && p.position == 0)
            });
        if !new_roll && movement.is_none() && !fx && !rail_turn {
            return None;
        }
        // A swap pair starts together, not one pawn after another.
        if let Some(m) = movement.filter(|m| m.source == "Swap") {
            if let Some(f) = previous {
                if let Some(other) = &f.movement {
                    if other.source == "Swap"
                        && m.from == other.to
                        && m.to == other.from
                        && m.player_id != other.player_id
                    {
                        if let Some(timing) = f.motion {
                            return Some(timing);
                        }
                    }
                }
            }
        }
        let mine_hit = fx && text.starts_with("Land Mine meledak");
        let collision = fx && text.starts_with("Friendly Fire aktif pada");
        // A follow-up movement or visible effect in the SAME resolution must
        // leave a readable landing beat. Ordinary moves and next-turn rolls
        // retain the shorter settle. Extend the already-planned frame before
        // the atomic action's snapshot is published, including a swap pair.
        if !new_roll && !lucky_check && !finish && self.motion_until_ms > now_ms() {
            let prior = self.recent_frames.iter().rev().find(|f| f.motion.is_some())
                .filter(|f| f.turn == self.turn)
                .and_then(|f| Some((f.motion?, f.movement.as_ref()?)));
            if let Some((t, landing)) = prior {
                // A routine roll landing directly on a snake/ladder should
                // trigger it promptly. A power-up arriving there retains the
                // longer readable chain beat. The start rail cannot be shortened.
                let direct_dice_portal = landing.source == "dice" &&
                    (movement.is_some_and(|m| m.player_id == landing.player_id && m.from == landing.to &&
                        ["Ular", "Tangga"].contains(&m.source.as_str())) ||
                     (fx && (text.contains("memblokir ular") || text.contains("memblokir tangga"))));
                let end = t.start_at_ms.saturating_add(t.duration_ms);
                let short_contact = mine_hit || direct_dice_portal || collision;
                let next_settle = if short_contact {
                    if t.settle_ms == MOVEMENT_SETTLE_MS && self.motion_until_ms == end.saturating_add(t.settle_ms) {
                        if mine_hit { MINE_CONTACT_MS } else { DICE_PORTAL_CONTACT_MS }
                    } else { t.settle_ms }
                } else { t.settle_ms.max(CHAIN_LANDING_PAUSE_MS) };
                if next_settle != t.settle_ms {
                    self.motion_until_ms = if short_contact { end.saturating_add(next_settle) } else { self.motion_until_ms.max(end.saturating_add(next_settle)) };
                    let turn = self.turn;
                    let extend = |frame: &mut Frame| {
                        if frame.turn == turn && frame.movement.is_some() {
                            if let Some(m) = &mut frame.motion {
                                if m.start_at_ms == t.start_at_ms && m.duration_ms == t.duration_ms {
                                    m.settle_ms = next_settle;
                                }
                            }
                        }
                    };
                    self.recent_frames.iter_mut().rev().for_each(extend);
                    self.replay.iter_mut().rev().take(48).for_each(extend);
                }
            }
        }
        let base = if new_roll {
            640.0
        } else if let Some(m) = movement {
            fn point(n: u8) -> (f64, f64) {
                if n == 0 {
                    return (50.0, 985.0);
                }
                let row = (n - 1) / 10;
                let offset = (n - 1) % 10;
                let col = if row % 2 == 1 { 9 - offset } else { offset };
                (
                    f64::from(col) * 100.0 + 50.0,
                    f64::from(9 - row) * 100.0 + 50.0,
                )
            }
            let a = point(m.from);
            let b = point(m.to);
            let distance = (b.0 - a.0).hypot(b.1 - a.1);
            match m.source.as_str() {
                "dice" => {
                    205.0 * f64::from(m.from.abs_diff(m.to).max(1))
                        + if m.from == 0 || m.to == 0 { 160.0 } else { 0.0 }
                }
                "Ular" => (1120.0 * distance / 620.0).clamp(790.0, 1580.0),
                "Tangga" => (730.0 * distance / 580.0).clamp(530.0, 1000.0),
                "Teleport" => 440.0,
                "Swap" => 520.0,
                "Land Mine" => 820.0,
                _ => 540.0,
            }
        } else {
            0.0
        };
        let factor = match self.settings.tempo {
            Tempo::Relaxed => 1.75,
            Tempo::Normal => 1.25,
            Tempo::Fast => 0.9,
        };
        // Effect announcements have a stable readable interval, even at fast tempo.
        let short_use = fx && text.rsplit_once(" menggunakan ")
            .is_some_and(|(_, item)| INSTANT_NOTICE_ITEMS.contains(&item));
        let mut duration_ms = if rail_turn {
            RAIL_LEAD_MS + 2 * RAIL_ROTATE_MS + (waiting - 1) * (RAIL_HOP_MS + RAIL_GAP_MS)
        } else if finish && !new_roll {
            720
        } else if unusable && !new_roll {
            900
        } else if lucky_check && !new_roll {
            260
        } else if (mine_hit || collision) && !new_roll {
            MINE_CUE_MS
        } else if short_use && !new_roll {
            // These effects animate their result, not a second icon flying
            // from the announcement to an avatar. Keep the notice readable
            // but move into that result promptly on the same shared clock.
            INSTANT_EFFECT_NOTICE_MS
        } else if fx && !new_roll {
            EFFECT_NOTICE_MS
        } else {
            (base * factor).round() as u64
        };
        let start_at_ms = self
            .motion_until_ms
            .max(now_ms().saturating_add(if new_roll { ROLL_LEAD_MS } else { MOTION_LEAD_MS }));
        let mut settle = if movement.is_some() {
            MOVEMENT_SETTLE_MS
        } else {
            0
        };
        if let Some(m) = movement.filter(|m| m.from == 0 || m.to == 0) {
            // Match the browser's 250ms hop, 90ms vacancy gap and 70ms lead.
            // Start filling only after a departing pawn has reached its first
            // board square. A returning pawn gives the rail time to open a seat.
            let waiting = self.players.iter()
                .filter(|p| p.member() && p.position == 0).count() as u64;
            if m.to == 0 || m.source == "Swap" {
                let neighbors = if m.to == 0 { waiting.saturating_sub(1) } else { waiting };
                duration_ms = duration_ms.max(RAIL_LEAD_MS + (RAIL_HOP_MS + RAIL_GAP_MS) * neighbors);
            }
            if m.from == 0 && m.to != 0 {
                let landing = if m.source == "dice" {
                    duration_ms.saturating_mul(365) / (205 * u64::from(m.to.max(1)) + 160)
                } else {
                    duration_ms
                };
                let rail_end = landing + RAIL_LEAD_MS + (RAIL_HOP_MS + RAIL_GAP_MS) * waiting;
                settle = settle.max(rail_end.saturating_add(RAIL_LEAD_MS).saturating_sub(duration_ms));
            }
        }
        self.motion_until_ms = start_at_ms
            .saturating_add(duration_ms)
            .saturating_add(settle);
        Some(MotionTiming {
            start_at_ms,
            duration_ms,
            settle_ms: settle,
        })
    }
    fn public_effect_state(&self) -> serde_json::Value {
        serde_json::json!({
            "friendlyFire": self.friendly_fire,
            "rankings": self.rankings,
            "players": self.players.iter().map(|p| serde_json::json!({
                "id":p.id, "locked":p.locked, "shield":p.shield, "trapShield":p.trap_shield,
                "reverse":p.reverse, "breakLadder":p.break_ladder, "freeze":p.freeze,
                "extra":p.extra, "extraNext":p.extra_next, "extraReady":p.extra_ready, "anchor":p.anchor,
                "charm":p.charm, "heavy":p.heavy, "winner":p.winner,
                "forfeited":p.forfeited, "departed":p.departed,
                "position":p.position, "rolls":p.rolls, "wins":p.wins,
                "boxes":p.boxes, "used":p.used, "snakes":p.snakes, "ladders":p.ladders, "traps":p.traps, "skipped":p.skipped
            })).collect::<Vec<_>>()
        })
    }
    fn effect_note(&mut self, i: usize, item: &str, origin: &str, text: String) {
        let cue = EffectCue { player_id: self.players[i].id.clone(), item: item.into(),
            position: self.players[i].position, origin: origin.into() };
        self.note(text);
        if let Some(last) = self.recent_frames.back_mut() {
            last.effect_cue = Some(cue);
        }
    }
    fn record_event(&mut self, text: String, movement: Option<Movement>) {
        self.version += 1;
        self.gameplay_version = self.version;
        self.log.push_back(text.clone());
        while self.log.len() > 75 {
            self.log.pop_front();
        }
        if self.phase != "lobby" {
            let motion = self.motion_timing(&text, movement.as_ref());
            let items = BoardItems {
                boxes: self.boxes.clone(),
                bombs: self.bombs.clone(),
                freeze_traps: self.freeze_traps.clone(),
            };
            let board_items = if self.presented_items.as_ref() != Some(&items) {
                self.presented_items = Some(items.clone());
                Some(items)
            } else {
                None
            };
            let mut frame = Frame {
                seq: self.version,
                turn: self.turn,
                text,
                positions: self
                    .players
                    .iter()
                    .map(|p| (p.id.clone(), p.position))
                    .collect(),
                dice: self.dice,
                current_id: self.current_id(),
                roll_number: self.roll_number,
                motion,
                movement,
                board_items,
                effect_state: Some(self.public_effect_state()),
                effect_cue: None,
            };
            if self.recent_frames.len() >= 48 {
                self.recent_frames.pop_front();
            }
            self.recent_frames.push_back(frame.clone());
            if self.replay.len() < 1200 {
                frame.board_items = None;
                frame.effect_state = None;
                self.replay.push(frame);
            }
        }
    }
    pub fn start(&mut self, i: usize) -> Result<(), String> {
        if self.players[i].id != self.host_id || self.phase != "lobby" {
            return Err("Hanya host dapat mulai dari lobby".into());
        }
        if self.players.len() < 2
            || self.players.iter().any(|p| {
                p.id != self.host_id
                    && (!p.ready || (!p.bot && now().saturating_sub(p.last_seen) > 45))
            })
        {
            return Err("Minimal dua pemain dan semua non-host harus ready dan terhubung".into());
        }
        self.players.retain(|p| p.member());
        match self.settings.turn_order {
            TurnOrder::Random => self.players.shuffle(&mut OsRng),
            TurnOrder::Join => {
                let host = &self.host_id;
                self.players.sort_by_key(|p| (p.id != *host, p.bot, p.join_order));
            }
        }
        self.match_id = random_token();
        self.turn = 1;
        self.current = 0;
        self.phase = "pre_roll".into();
        self.dice = None;
        self.roll_number = 0;
        self.opening_until_ms = now_ms() + TURN_ORDER_INTRO_MS;
        self.motion_until_ms = self.opening_until_ms;
        self.friendly_fire = 0;
        self.bombs.clear();
        self.freeze_traps.clear();
        self.boxes.clear();
        self.rankings.clear();
        self.forfeit_rank.clear();
        self.replay.clear();
        self.recent_frames.clear();
        self.presented_items = None;
        self.queue.clear();
        self.pending = None;
        self.continue_deadline = 0;
        for p in &mut self.players {
            p.position = 0;
            p.locked = self.settings.hardcore;
            p.winner = false;
            p.forfeited = false;
            p.departed = false;
            p.continuing = false;
            if !self.continued_session {
                p.inventory.clear();
                p.deferred_mines = 0;
                p.wins = 0;
            }
            p.shield = 0;
            p.trap_shield = 0;
            p.reverse = 0;
            p.break_ladder = 0;
            p.freeze = 0;
            p.extra = 0;
            p.extra_next = 0;
            p.extra_ready = false;
            p.anchor = false;
            p.charm = 0;
            p.heavy = 0;
            p.reverse_notice_pending = false;
            p.heavy_notice_pending = false;
            p.lucky_chance = 0.15;
            p.rolls = 0;
            p.turns = 0;
            p.boxes = 0;
            p.used = 0;
            p.snakes = 0;
            p.ladders = 0;
            p.traps = 0;
            p.skipped = 0;
            p.missed_turns = 0;
        }
        self.seed_arena_traps();
        self.respawn();
        self.note(match self.settings.turn_order {
            TurnOrder::Random => "Pertandingan dimulai. Giliran diacak.",
            TurnOrder::Join => "Pertandingan dimulai. Giliran sesuai urutan bergabung.",
        }.into());
        self.prepare_turn();
        // The opening presentation is shared and cannot consume the first turn's clock.
        self.deadline = self.deadline.saturating_add(self.opening_until_ms.saturating_sub(now_ms()).div_ceil(1000));
        Ok(())
    }
    fn seed_arena_traps(&mut self) {
        // All initial hazards have been generated or rederived by the server.
        // Classic stays pure; even custom difficulty templates never spawn traps there.
        if !self.settings.power()
            || (self.map.starting_mines.is_empty() && self.map.starting_freeze_traps.is_empty())
        {
            return;
        }
        for &p in &self.map.starting_mines {
            let hits = if self.settings.bomb_landing {
                rng(1, self.settings.bomb_landing_limit)
            } else {
                1
            };
            self.bombs.insert(
                p,
                Trap {
                    owner_id: "arena".into(),
                    armed: true, owner_safe: false,
                    remaining_hits: hits,
                    initial_hits: hits,
                },
            );
        }
        for &p in &self.map.starting_freeze_traps {
            self.freeze_traps.insert(
                p,
                Trap {
                    owner_id: "arena".into(),
                    armed: true, owner_safe: false,
                    remaining_hits: 1,
                    initial_hits: 1,
                },
            );
        }
        self.note(format!(
            "Arena: {} mine dan {} freeze trap aktif",
            self.bombs.len(),
            self.freeze_traps.len()
        ));
    }
    fn respawn(&mut self) {
        if !self.settings.power() {
            return;
        }
        let mut valid: Vec<u8> = (2..=98)
            .filter(|p| {
                !self.map.ladders.contains_key(p)
                    && !self.map.snakes.contains_key(p)
                    && !self.bombs.contains_key(p)
                    && !self.freeze_traps.contains_key(p)
                    && !self.boxes.contains(p)
                    && !self.players.iter().any(|x| x.position == *p && x.active())
            })
            .collect();
        valid.shuffle(&mut OsRng);
        while self.boxes.len() < 5 && !valid.is_empty() {
            self.boxes.push(valid.pop().unwrap())
        }
    }
    fn set_pre_roll(&mut self) {
        self.phase = "pre_roll".into();
        self.deadline = now()
            + self
                .settings
                .tempo
                .turn_seconds(self.players[self.current].bot);
    }
    fn finish_if_last(&mut self) -> bool {
        if self.phase == "lobby" || self.phase == "game_over" {
            return self.phase == "game_over";
        }
        let mut active = self.players.iter().filter(|p| p.active());
        let first = active.next().map(|p| p.id.clone());
        if active.next().is_some() {
            return false;
        }
        if let Some(id) = first {
            if self.rankings.is_empty() {
                if let Some(i) = self.idx(&id) {
                    self.players[i].wins += 1;
                }
            }
            if !self.rankings.contains(&id) {
                self.rankings.push(id);
            }
        }
        self.phase = "game_over".into();
        self.deadline = 0;
        self.pending = None;
        self.queue.clear();
        self.continue_deadline = now().max(self.motion_until_ms.div_ceil(1000)) + 60;
        self.previous_participants = self
            .players
            .iter()
            .filter(|p| p.member() && !p.bot)
            .map(|p| p.id.clone())
            .collect();
        for p in &mut self.players {
            p.continuing = p.bot && p.member();
        }
        self.note("Pertandingan selesai!".into());
        true
    }
    fn prepare_turn(&mut self) {
        if self.finish_if_last() {
            return;
        }
        self.acted = false;
        self.action_count = 0;
        self.dice = None;
        self.resume_roll = false;
        self.players[self.current].turns += 1;
        let p = &mut self.players[self.current];
        if p.anchor && p.turns > p.anchor_birth {
            p.anchor = false
        }
        self.set_pre_roll();
        self.note(format!(
            "Giliran {}",
            self.players[self.current].profile.nickname
        ));
        // Personal-turn effects are consumed only when a new turn starts.
        // A Freeze obtained during the current turn never cancels that turn.
        if self.players[self.current].freeze > 0 {
            let i = self.current;
            self.players[i].freeze -= 1;
            self.players[i].skipped += 1;
            self.note(format!(
                "{} kehilangan satu giliran karena Freeze",
                self.players[i].profile.nickname
            ));
            self.end_turn();
            return;
        }
        // A rejected automatic or overflow Land Mine is never erased. Place
        // at most one on the next legal playable personal turn; do not reroll
        // rewards, exceed the three normal inventory slots or keep overwriting.
        let i = self.current;
        if self.players[i].deferred_mines > 0 && self.mine_placement_problem(i).is_none() {
            self.players[i].deferred_mines -= 1;
            self.note(format!("{} memasang Land Mine yang ditahan", self.players[i].profile.nickname));
            self.apply_item(i, "land-mine", None);
        }
        // Keep queued Double Dice through a frozen turn; it activates on the
        // next playable personal turn, never on the turn it was acquired.
        let p = &mut self.players[self.current];
        p.extra = std::mem::take(&mut p.extra_next).min(2);
        p.extra_ready = false;
        // Reserved during the main roll; announce only when a bonus is playable.
        if p.extra > 0 {
            self.note("Double Dice: roll tambahan tersimpan".into());
        }
    }
    fn end_turn(&mut self) {
        let i = self.current;
        let p = &mut self.players[i];
        p.extra = 0;
        p.extra_ready = false;
        self.turn += 1;
        self.respawn();
        if self.finish_if_last() {
            return;
        }
        for _ in 0..self.players.len() {
            self.current = (self.current + 1) % self.players.len();
            if self.players[self.current].active() {
                break;
            }
        }
        self.prepare_turn();
    }
    fn arm_traps_at(&mut self, i: usize, position: u8) {
        let id = &self.players[i].id;
        for (pos, trap) in self.bombs.iter_mut().chain(self.freeze_traps.iter_mut()) {
            if *pos == position && &trap.owner_id == id {
                trap.armed = true;
                trap.owner_safe = false;
            }
        }
    }
    fn arm_opponent_traps_after_dice(&mut self, i: usize) {
        let id = &self.players[i].id;
        let mut changed = false;
        for trap in self.bombs.values_mut().chain(self.freeze_traps.values_mut()) {
            if !trap.armed && &trap.owner_id != id {
                trap.armed = true;
                trap.owner_safe = true; // includes old persisted unarmed traps
                changed = true;
            }
        }
        if changed {
            // Published on the dice frame; frontend applies boardItems AFTER
            // the die stops, before starting the pawn's movement.
            let items = BoardItems { boxes: self.boxes.clone(), bombs: self.bombs.clone(), freeze_traps: self.freeze_traps.clone() };
            self.presented_items = Some(items.clone());
            if let Some(frame) = self.recent_frames.back_mut() { frame.board_items = Some(items); }
        }
    }
    fn arm_opponent_traps_on_contact(&mut self, i: usize, position: u8) {
        let id = &self.players[i].id;
        let mut changed = false;
        for (pos, trap) in self.bombs.iter_mut().chain(self.freeze_traps.iter_mut()) {
            if *pos == position && !trap.armed && &trap.owner_id != id {
                trap.armed = true;
                trap.owner_safe = true;
                changed = true;
            }
        }
        if changed { self.note("Jebakan aktif saat kontak".into()); }
    }
    fn step(&mut self, i: usize, to: u8, source: &str) {
        let old = self.players[i].position;
        if old == to {
            return;
        }
        self.arm_traps_at(i, old);
        let id = self.players[i].id.clone();
        self.players[i].position = to;
        self.record_event(
            format!(
                "{}: {old} → {to} ({source})",
                self.players[i].profile.nickname
            ),
            Some(Movement {
                player_id: id,
                from: old,
                to,
                source: source.to_owned(),
            }),
        );
    }
    fn win(&mut self, i: usize) {
        if !self.players[i].active() {
            return;
        }
        self.players[i].winner = true;
        self.players[i].locked = false;
        self.players[i].extra = 0;
        self.players[i].extra_next = 0;
        self.players[i].extra_ready = false;
        if self.rankings.is_empty() {
            self.players[i].wins += 1;
        }
        self.rankings.push(self.players[i].id.clone());
        self.effect_note(i, "finish", "finish", format!(
            "🏆 {} finis #{}",
            self.players[i].profile.nickname,
            self.rankings.len()
        ));
    }
    fn move_to(&mut self, i: usize, to: u8, source: &str) {
        if !self.players[i].active() || to > 100 || self.players[i].position == to {
            return;
        }
        self.step(i, to, source);
        self.landing(i, source == "dice")
    }
    fn landing(&mut self, i: usize, direct_dice: bool) {
        self.landing_with_fire(i, direct_dice, self.friendly_fire > 0);
    }
    fn roll_move_to(&mut self, i: usize, to: u8, fire_on_contact: bool) {
        self.step(i, to, "dice");
        self.landing_with_fire(i, true, fire_on_contact);
    }
    fn landing_with_fire(&mut self, i: usize, direct_dice: bool, fire_on_contact: bool) {
        let (blocked_ladder, blocked_snake, blocked_trap) = self.resolve_landing(i, direct_dice, false, fire_on_contact);
        // A dice-driven chain spends its charge in roll_inner, even if no
        // ladder was reached. An independent power-up spends one charge only
        // after at least one actual block, never more than once in the chain.
        if blocked_ladder && !direct_dice {
            self.players[i].break_ladder = self.players[i].break_ladder.saturating_sub(1);
            self.note(format!("Break Ladders {}: tersisa {} roll",
                self.players[i].profile.nickname, self.players[i].break_ladder));
        }
        if blocked_snake && !direct_dice {
            self.players[i].shield = self.players[i].shield.saturating_sub(1);
            self.note(format!("Shield {}: tersisa {} charge",
                self.players[i].profile.nickname, self.players[i].shield));
        }
        if blocked_trap && !direct_dice {
            self.players[i].trap_shield = self.players[i].trap_shield.saturating_sub(1);
            self.note(format!("Shield Trap {}: tersisa {} charge",
                self.players[i].profile.nickname, self.players[i].trap_shield));
        }
    }
    // A protection covers its entire landing chain. Spend only once after
    // the resolution (one normal roll, or one independent actual block).
    fn resolve_landing(&mut self, i: usize, direct_dice: bool, stationary_first: bool, fire_on_contact: bool) -> (bool, bool, bool) {
        let mut blocked_ladder = false;
        let mut blocked_snake = false;
        let mut blocked_trap = false;
        let mut seen = HashSet::new();
        for depth in 0..32 {
            if !self.players[i].active() {
                return (blocked_ladder, blocked_snake, blocked_trap);
            }
            let p = self.players[i].position;
            if p == 100 {
                self.win(i);
                return (blocked_ladder, blocked_snake, blocked_trap);
            }
            if p == 0 {
                return (blocked_ladder, blocked_snake, blocked_trap);
            }
            // Track changing trap durability; portal cycles are disallowed at map validation.
            let signature = (
                p,
                self.bombs.get(&p).map(|b| b.remaining_hits).unwrap_or(0),
                self.freeze_traps.get(&p).is_some(),
            );
            if !seen.insert(signature) {
                self.note("Chain dihentikan: siklus terdeteksi".into());
                return (blocked_ladder, blocked_snake, blocked_trap);
            }
            // An accepted stationary roll counts as returning to the tile for
            // trap contact only, including freshly armed owner traps. It does
            // not replay portals, collisions or gifts. A mine displacement
            // creates a real landing; following chain steps are normal.
            let stationary = depth == 0 && stationary_first;
            if !stationary {
                if depth == 0 && direct_dice && fire_on_contact {
                    let others: Vec<usize> = (0..self.players.len())
                        .filter(|&j| {
                            j != i && self.players[j].active() && self.players[j].position == p
                        })
                        .collect();
                    for j in others {
                        self.effect_note(j, "friendly-fire", "collision", format!(
                            "Friendly Fire aktif pada {}",
                            self.players[j].profile.nickname
                        ));
                        self.step(j, 0, "Friendly Fire");
                    }
                }
                if let Some(&to) = self.map.snakes.get(&p) {
                    if self.players[i].shield == 0 {
                        self.players[i].snakes += 1;
                        self.step(i, to, "Ular");
                        continue;
                    } else {
                        blocked_snake = true;
                        self.effect_note(i, "shield", "blocked", format!(
                            "Shield {} memblokir ular",
                            self.players[i].profile.nickname
                        ));
                    }
                }
                if let Some(&to) = self.map.ladders.get(&p) {
                    if self.players[i].break_ladder == 0 {
                        self.players[i].ladders += 1;
                        self.step(i, to, "Tangga");
                        continue;
                    } else {
                        blocked_ladder = true;
                        self.effect_note(i, "break-ladders", "blocked", format!(
                            "Break Ladders {} memblokir tangga",
                            self.players[i].profile.nickname
                        ));
                    }
                }
            }
            self.arm_opponent_traps_on_contact(i, p);
            let owner = &self.players[i].id;
            if self.bombs.get(&p).is_some_and(|t| t.armed && (!t.owner_safe || &t.owner_id != owner)) {
                let t = self.bombs.get_mut(&p).unwrap();
                t.remaining_hits -= 1;
                if t.remaining_hits == 0 {
                    self.bombs.remove(&p);
                }
                self.players[i].traps += 1;
                if self.players[i].trap_shield == 0 {
                    self.effect_note(i, "land-mine", "trap", format!("Land Mine meledak di petak {p}"));
                    self.step(i, p.saturating_sub(10), "Land Mine");
                    continue;
                } else {
                    blocked_trap = true;
                    self.effect_note(i, "shield-trap", "blocked", "Shield Trap memblokir Land Mine".into());
                }
            }
            if self.freeze_traps.get(&p).is_some_and(|t| t.armed && (!t.owner_safe || t.owner_id != self.players[i].id)) {
                self.freeze_traps.remove(&p);
                self.players[i].traps += 1;
                if self.players[i].trap_shield == 0 {
                    self.players[i].freeze = self.players[i].freeze.saturating_add(1).min(2);
                    self.effect_note(i, "freeze", "trap", "Freeze Trap aktif".into());
                } else {
                    blocked_trap = true;
                    self.effect_note(i, "shield-trap", "blocked", "Shield Trap memblokir Freeze Trap".into());
                }
            }
            if !stationary && self.settings.power() {
                if let Some(ix) = self.boxes.iter().position(|&x| x == p) {
                    self.boxes.remove(ix);
                    self.reward(i, "Board");
                }
            }
            return (blocked_ladder, blocked_snake, blocked_trap);
        }
        self.note("Chain dihentikan: batas 32".into());
        (blocked_ladder, blocked_snake, blocked_trap)
    }
    fn reward(&mut self, i: usize, source: &str) {
        if !self.players[i].active() || !self.settings.power() {
            return;
        }
        let item = draw_item(self.players[i].locked).to_string();
        self.players[i].boxes += 1;
        self.effect_note(i, "gift", if source == "Board" { "gift" } else { "notice" }, format!(
            "{} memperoleh {} Mystery Box",
            self.players[i].profile.nickname, source
        ));
        self.queue.push_back(Reward {
            player: i,
            item,
            source: source.into(),
            number: self.players[i].boxes,
        })
    }
    // A completed authoritative action can contain several visual moves. Give
    // the next turn/decision its full clock after a bounded animation allowance.
    fn extend_motion_deadline(&mut self, since: u64, _rolled: bool) {
        if self.deadline == 0
            || self.phase == "game_over"
            || !self
                .recent_frames
                .iter()
                .any(|f| f.seq > since && f.motion.is_some())
        {
            return;
        }
        // Give every participant the same full decision/turn clock after the
        // authoritative presentation schedule (including the shared lead time).
        let remaining = self.motion_until_ms.saturating_sub(now_ms());
        self.deadline = self.deadline.saturating_add(remaining.div_ceil(1000));
    }
    pub fn roll(&mut self, i: usize) -> Result<(), String> {
        if !self.can_roll(i) {
            return Err("Bukan giliran atau resolusi belum selesai".into());
        }
        let before = self.version;
        self.roll_inner(i, None);
        self.extend_motion_deadline(before, true);
        Ok(())
    }
    fn can_roll(&self, i: usize) -> bool {
        self.phase == "pre_roll"
            && i == self.current
            && self.players[i].active()
            && self.pending.is_none()
    }
    fn stationary_roll(&mut self, i: usize, reason: &str) {
        let p = self.players[i].position;
        // Treat a valid stationary roll as a return to the current tile for
        // trap contact. Arm first and publish the armed board frame after the
        // dice frame, then trigger on that same roll after a short visual beat.
        self.arm_traps_at(i, p);
        self.note(reason.into());
        if self.bombs.get(&p).is_some_and(|t| t.armed && (!t.owner_safe || t.owner_id != self.players[i].id))
            || self.freeze_traps.get(&p).is_some_and(|t| t.armed && (!t.owner_safe || t.owner_id != self.players[i].id))
        {
            self.motion_until_ms = self.motion_until_ms.max(now_ms()).saturating_add(MINE_CONTACT_MS);
            self.resolve_landing(i, true, true, false);
        }
    }
    fn roll_inner(&mut self, i: usize, forced: Option<u8>) {
        let locked = self.players[i].locked;
        let charm = self.players[i].charm;
        let reverse = self.players[i].reverse;
        let heavy = self.players[i].heavy;
        let d = forced.unwrap_or_else(|| {
            if heavy > 0 {
                let x = rng(1, 12);
                if x <= 9 {
                    (x - 1) / 3 + 1
                } else {
                    x - 6
                }
            } else {
                rng(1, 6)
            }
        });
        self.phase = "resolving".into();
        self.acted = true;
        if heavy > 0 && std::mem::take(&mut self.players[i].heavy_notice_pending) {
            self.effect_note(i, "heavy-dice", "notice", format!(
                "Heavy Dice aktif · {}",
                self.players[i].profile.nickname
            ));
        }
        if reverse > 0 && !locked && std::mem::take(&mut self.players[i].reverse_notice_pending) {
            self.effect_note(i, "reverse-dice", "notice", format!(
                "Reverse Dice aktif · {}",
                self.players[i].profile.nickname
            ));
        }
        self.roll_number += 1;
        self.players[i].rolls += 1;
        self.dice = Some(d);
        self.note(format!("{} roll {d}", self.players[i].profile.nickname));
        self.arm_opponent_traps_after_dice(i);
        // The dice frame keeps the old count. The next movement/standstill
        // frame presents the decrement exactly at initial contact, before any
        // chain. Preserve last-charge collision eligibility for this roll.
        let fire_on_contact = self.friendly_fire > 0;
        self.friendly_fire = self.friendly_fire.saturating_sub(1);
        let p = self.players[i].position;
        if locked {
            if d == 1 {
                self.players[i].locked = false;
                self.note(format!(
                    "{} membuka Hardcore Lock",
                    self.players[i].profile.nickname
                ));
                self.roll_move_to(i, 1, fire_on_contact)
            } else {
                self.stationary_roll(i, "Hardcore: perlu angka 1")
            }
        } else if reverse > 0 {
            let to = p.saturating_sub(d);
            if to == p {
                self.stationary_roll(i, "Reverse Dice: posisi tidak berubah");
            } else {
                self.roll_move_to(i, to, fire_on_contact);
            }
        } else if p + d <= 100 {
            self.roll_move_to(i, p + d, fire_on_contact)
        } else {
            self.stationary_roll(i, "Overshoot: posisi tidak berubah");
        }
        if self.settings.power() && self.players[i].active() {
            if charm > 0 { self.effect_note(i, "lucky-charm", "roll-check", "Lucky Charm: peluang hadiah diperiksa".into()); }
            let chance = (self.players[i].lucky_chance + if charm > 0 { 0.10 } else { 0.0 })
                .clamp(0.05, 0.35)
                * if locked { 0.35 } else { 1.0 };
            if OsRng.gen_bool(chance) {
                self.players[i].lucky_chance = (self.players[i].lucky_chance - 0.05).max(0.05);
                self.reward(i, "Lucky")
            } else {
                self.players[i].lucky_chance = (self.players[i].lucky_chance + 0.015).min(0.35)
            }
        }
        let player = &mut self.players[i];
        player.reverse = player.reverse.saturating_sub(1);
        player.break_ladder = player.break_ladder.saturating_sub(1);
        player.shield = player.shield.saturating_sub(1);
        player.trap_shield = player.trap_shield.saturating_sub(1);
        player.charm = player.charm.saturating_sub(1);
        player.heavy = player.heavy.saturating_sub(1);
        if player.reverse == 0 {
            player.reverse_notice_pending = false;
        }
        if player.heavy == 0 {
            player.heavy_notice_pending = false;
        }
        // History still contains one roll-spent log; the displayed counter
        // already changed in the first landing frame. No chain spends twice.
        if fire_on_contact {
            self.note(format!("Friendly Fire: {} roll tersisa", self.friendly_fire));
        }
        self.resume_roll = true;
        self.process_queue();
    }
    fn process_queue(&mut self) {
        while self.pending.is_none() {
            if let Some(r) = self.queue.pop_front() {
                if !self.players[r.player].active() {
                    continue;
                }
                if self.action_count >= 16 {
                    self.note("Batas chain reward tercapai".into());
                    self.queue.clear();
                    break;
                }
                self.action_count += 1;
                if self.settings.tactical_inventory && !self.players[r.player].bot {
                    self.pending = Some(Pending {
                        player_id: self.players[r.player].id.clone(),
                        item: r.item,
                        kind: "reward".into(),
                        source: r.source,
                        number: r.number,
                    });
                    self.phase = "decision".into();
                    self.deadline = now() + self.settings.tempo.decision_seconds();
                    self.version += 1;
                    self.gameplay_version = self.version;
                    return;
                }
                if self.item_at_cap(r.player, &r.item) {
                    self.note(format!("{} membuang item", self.players[r.player].profile.nickname));
                    continue;
                }
                if self.settings.tactical_inventory && self.players[r.player].bot {
                    if ["break-ladders", "reverse-dice", "heavy-dice"].contains(&r.item.as_str()) {
                        self.note(format!(
                            "{} membuang item",
                            self.players[r.player].profile.nickname
                        ));
                    } else if r.item == "freeze" {
                        if self.players[r.player].position > 0 {
                            // A bot may decide to use the gift, but its random
                            // outcome is identical to that of a human player.
                            self.apply_item(r.player, &r.item, None);
                        }
                    } else {
                        self.apply_item(r.player, &r.item, None);
                    }
                } else {
                    self.apply_item(r.player, &r.item, None);
                }
            } else {
                break;
            }
        }
        if self.pending.is_some() {
            return;
        }
        if self.finish_if_last() {
            return;
        }
        if !self.players[self.current].active() {
            self.end_turn();
            return;
        }
        if self.resume_roll {
            self.resume_roll = false;
            let i = self.current;
            let was_bonus = self.players[i].extra_ready;
            if self.players[i].extra > 0 {
                self.players[i].extra -= 1;
                self.players[i].extra_ready = true;
                self.set_pre_roll();
                // Resolve the main dice, every movement and pending reward
                // before lighting the existing badge and emitting one cue.
                if !was_bonus {
                    self.effect_note(i, "double-dice", "notice", DOUBLE_DICE_ACTIVATION.into());
                }
                self.note("Roll tambahan Double Dice tersedia".into());
            } else {
                self.players[i].extra_ready = false;
                self.end_turn();
            }
        } else {
            self.set_pre_roll();
        }
    }
    fn remaining_rewards(&self, i: usize) -> usize {
        let id = &self.players[i].id;
        self.queue.iter().filter(|r| r.player == i).count()
            + usize::from(self.pending.as_ref().is_some_and(|p| &p.player_id == id))
    }
    fn mine_placement_problem(&self, i: usize) -> Option<&'static str> {
        let p = self.players[i].position;
        if p == 0 || p == 100 { Some("START/FINISH tidak boleh dipasangi bom") }
        else if self.map.snakes.contains_key(&p) { Some("kepala ular tidak boleh dipasangi bom") }
        else if !self.settings.bomb_landing && self.bombs.contains_key(&p) { Some("petak sudah berisi bom") }
        else { None }
    }
    fn item_at_cap(&self, i: usize, item: &str) -> bool {
        let p = &self.players[i];
        match item {
            "friendly-fire" => self.friendly_fire >= 16,
            "shield" => p.shield >= 2,
            "shield-trap" => p.trap_shield >= 2,
            "break-ladders" => p.break_ladder >= 2,
            "reverse-dice" => p.reverse >= 2,
            "lucky-charm" => p.charm >= 2,
            "heavy-dice" => p.heavy >= 1,
            "double-dice" => if self.current == i && !self.acted {
                p.extra >= 2
            } else {
                p.extra_next >= 2
            },
            "freeze" => p.freeze >= 2,
            // Anchor already lasts until its owner's next personal turn.
            // A duplicate in the same validity period cannot extend it.
            "anchor" => p.anchor && p.anchor_birth == p.turns,
            _ => false,
        }
    }
    // An item with no legal movement must never fake an activation or consume
    // a kept box. The blind reward remains pending for Keep/Discard; only its
    // owner receives the rejection and reason.
    fn movement_use_problem(&self, i: usize, item: &str) -> Option<&'static str> {
        let p = &self.players[i];
        match item {
            "dash" if p.locked => Some("Dash tidak berefek: Hardcore Lock masih aktif"),
            "dash" if p.position >= 100 => Some("Dash tidak berefek: sudah mencapai FINISH"),
            "gravity" if p.locked => Some("Gravity tidak berefek: Hardcore Lock masih aktif"),
            _ => None,
        }
    }
    fn inventory_use_problem(&self, i: usize, item: &str) -> Option<String> {
        if let Some(reason) = self.movement_use_problem(i, item) {
            return Some(format!("{reason}. Item tetap tersimpan."));
        }
        if self.item_at_cap(i, item) {
            return Some("Efek sudah mencapai batas maksimum. Item tetap tersimpan.".into());
        }
        if item == "land-mine" {
            if let Some(reason) = self.mine_placement_problem(i) {
                return Some(format!("Petak tidak valid: {reason}. Land Mine tetap tersimpan."));
            }
        }
        None
    }
    fn ladder_foot_hint(&self, position: u8) -> &'static str {
        if self.map.ladders.contains_key(&position) { " · kaki tangga: hanya kena jika gagal naik" } else { "" }
    }
    fn defer_mine(&mut self, i: usize) {
        self.players[i].deferred_mines = self.players[i].deferred_mines.saturating_add(1);
        self.note(format!("{}: Petak tidak valid · hadiah ditahan",self.players[i].profile.nickname));
    }
    pub fn decide(&mut self, i: usize, choice: &str) -> Result<RewardReceipt, String> {
        let p = self.pending.clone().ok_or("Tidak ada keputusan pending")?;
        if p.player_id != self.players[i].id {
            return Err("Bukan keputusan milikmu".into());
        }
        if p.kind != "reward" || !["use", "keep", "discard"].contains(&choice) {
            return Err("Pilihan reward salah".into());
        }
        // A blind gift is still sealed on an invalid attempt. Do not mutate
        // pending state, announce the item publicly, or consume inventory.
        let fallback = if self.players[i].inventory.len() < 3 {
            "pilih Keep atau Discard"
        } else {
            "inventory penuh, pilih Discard"
        };
        if choice == "keep" && self.players[i].inventory.len() >= 3 {
            return Err("Inventory penuh. Hadiah tetap tersedia; pilih Use Now atau Discard.".into());
        }
        if choice == "use" && self.item_at_cap(i, &p.item) {
            return Err(format!("Efek sudah mencapai batas maksimum. Hadiah tetap tersedia; {fallback}."));
        }
        if choice == "use" {
            if let Some(reason) = self.movement_use_problem(i, &p.item) {
                return Err(format!("{reason}. Hadiah tetap tersedia; {fallback}."));
            }
        }
        let before = self.version;
        self.pending = None;
        self.phase = "resolving".into();
        let invalid_mine = if p.item == "land-mine" && choice == "use" { self.mine_placement_problem(i) } else { None };
        let (outcome, item, detail) = match choice {
            "use" if invalid_mine.is_some() => {
                let reason=invalid_mine.unwrap();
                if self.players[i].inventory.len() < 3 {
                    self.players[i].inventory.push(p.item.clone());
                    self.note(format!("{} menyimpan item karena petak tidak valid", self.players[i].profile.nickname));
                    ("kept", "sealed".to_string(), format!("Petak tidak valid: {reason}. Land Mine disimpan, tidak dikonsumsi."))
                } else {
                    self.defer_mine(i);
                    ("kept", "sealed".to_string(), format!("Petak tidak valid: {reason}. Inventory penuh; Land Mine ditahan hingga giliran dengan petak sah."))
                }
            }
            "keep" if self.players[i].inventory.len() < 3 => {
                self.players[i].inventory.push(p.item.clone());
                self.note(format!(
                    "{} menyimpan item",
                    self.players[i].profile.nickname
                ));
                (
                    "kept",
                    "sealed".to_string(),
                    format!("Inventory {}/3 terisi", self.players[i].inventory.len()),
                )
            }
            "use" => {
                self.apply_item(i, &p.item, None);
                ("used", p.item.clone(), self.effect_detail(i, &p.item))
            }
            _ => {
                self.note(format!(
                    "{} membuang item",
                    self.players[i].profile.nickname
                ));
                ("discarded", p.item.clone(), "Hadiah dibuang.".into())
            }
        };
        if self.pending.is_none() {
            self.process_queue();
        }
        self.extend_motion_deadline(before, false);
        Ok(RewardReceipt {
            outcome: outcome.into(),
            item,
            source: p.source,
            number: p.number,
            remaining: self.remaining_rewards(i),
            detail,
        })
    }
    fn effect_detail(&self, i: usize, item: &str) -> String {
        let p = &self.players[i];
        match item {
            "shield" => format!("Perlindungan ular aktif · {} charge", p.shield),
            "shield-trap" => format!(
                "Perlindungan jebakan aktif · {} charge",
                p.trap_shield
            ),
            "gravity" | "teleport" | "swap-place" | "dash" => {
                format!("Posisi akhir: petak {}", p.position)
            }
            "freeze" => {
                if p.freeze > 0 {
                    "Self Freeze · giliran pribadi berikutnya dilewati".into()
                } else {
                    "Efek Freeze diselesaikan server".into()
                }
            }
            "land-mine" => format!("Land Mine · petak {}{}", p.position, self.ladder_foot_hint(p.position)),
            "double-dice" => if self.current == i && !self.acted {
                "Double Dice · giliran ini, bonus siap setelah roll utama".into()
            } else {
                "Double Dice · aktif pada giliran pribadi berikutnya".into()
            },
            "break-ladders" => "Break Ladders · langsung aktif; berkurang setiap roll atau jika gerak item memblokir tangga".into(),
            "reverse-dice" | "heavy-dice" | "lucky-charm" | "friendly-fire"
            | "anchor" | "cleanse" => "Efek item diterapkan.".into(),
            _ => "Item dipakai.".into(),
        }
    }
    pub fn use_inventory(&mut self, i: usize, slot: usize) -> Result<RewardReceipt, String> {
        if !self.settings.tactical_inventory
            || !self.can_roll(i)
            || slot >= self.players[i].inventory.len()
            || self.action_count >= 16
        {
            return Err("Inventory tidak bisa digunakan saat ini".into());
        }
        if let Some(problem) = self.inventory_use_problem(i, &self.players[i].inventory[slot]) {
            return Err(problem);
        }
        let before = self.version;
        self.action_count += 1;
        let item = self.players[i].inventory.remove(slot);
        self.phase = "resolving".into();
        self.resume_roll = false;
        self.apply_item(i, &item, None);
        let detail = self.effect_detail(i, &item);
        if self.pending.is_none() {
            self.process_queue();
        }
        self.extend_motion_deadline(before, false);
        Ok(RewardReceipt {
            outcome: "used".into(),
            item,
            source: "Inventory".into(),
            number: 0,
            remaining: self.remaining_rewards(i),
            detail,
        })
    }
    pub fn clear_inventory(&mut self, i: usize) -> Result<(), String> {
        if !self.settings.tactical_inventory || !self.can_roll(i) {
            return Err("Inventory belum bisa dibersihkan".into());
        }
        self.players[i].inventory.clear();
        self.players[i].deferred_mines = 0;
        self.note("Inventory dibersihkan".into());
        Ok(())
    }
    fn apply_item(&mut self, i: usize, item: &str, freeze_choice: Option<&str>) {
        if !self.settings.power() || !self.players[i].active() {
            return;
        }
        if item == "land-mine" && self.mine_placement_problem(i).is_some() {
            self.defer_mine(i);
            return;
        }
        if self.item_at_cap(i, item) {
            return;
        }
        if let Some(reason) = self.movement_use_problem(i, item) {
            // Automatic reward (bot or non-tactical): explicit no-effect cue,
            // without falsely advertising a Dash/Gravity travel animation.
            self.effect_note(i, item, "unusable", format!("{}: {reason}", self.players[i].profile.nickname));
            return;
        }
        self.players[i].used += 1;
        if item == "double-dice" {
            // Eligibility depends on the recipient's actual turn and first
            // roll, not on the reward source. A pre-roll tile reward and a
            // kept inventory item behave alike. Once a roll was made (even
            // if a bonus remains), or outside the owner's turn, defer it.
            if self.current == i && !self.acted {
                let first = self.players[i].extra == 0;
                self.players[i].extra = self.players[i].extra.saturating_add(1).min(2);
                if first {
                    self.note(format!("{} menyiapkan Double Dice untuk giliran ini", self.players[i].profile.nickname));
                } else {
                    self.note(format!("{} menambah Double Dice untuk giliran ini", self.players[i].profile.nickname));
                }
            } else {
                self.players[i].extra_next = self.players[i].extra_next.saturating_add(1).min(2);
                self.note(format!(
                    "{} menyiapkan Double Dice untuk giliran berikutnya",
                    self.players[i].profile.nickname
                ));
            }
            return;
        }
        if item == "reverse-dice" || item == "heavy-dice" {
            let p = &mut self.players[i];
            let name = if item == "reverse-dice" {
                // Refreshing a running status only changes its remaining count.
                if p.reverse == 0 {
                    p.reverse_notice_pending = true;
                }
                p.reverse = p.reverse.max(2);
                "Reverse Dice"
            } else {
                if p.heavy == 0 {
                    p.heavy_notice_pending = true;
                }
                p.heavy = p.heavy.max(1);
                "Heavy Dice"
            };
            self.note(format!(
                "{} menyiapkan {name} untuk roll berikutnya",
                self.players[i].profile.nickname
            ));
            return;
        }
        self.effect_note(i, item, "notice", format!(
            "{} menggunakan {}",
            self.players[i].profile.nickname, item
        ));
        let use_seq = self.version;
        let freeze_before = self.players[i].freeze;
        let p = self.players[i].position;
        match item {
            "friendly-fire" => self.friendly_fire = self.friendly_fire.max(rng(5, 16)),
            "shield" => {
                self.players[i].shield = self.players[i].shield.saturating_add(protection_charges(p, rng(0, 99))).min(2);
            }
            "shield-trap" => {
                self.players[i].trap_shield = self.players[i].trap_shield.saturating_add(protection_charges(p, rng(0, 99))).min(2);
            }
            "swap-place" => {
                let targets: Vec<usize> = (0..self.players.len())
                    .filter(|&j| {
                        j != i
                            && self.players[j].active()
                            && !self.players[j].anchor
                            && (self.players[i].locked || !self.players[j].locked)
                    })
                    .collect();
                let up: Vec<_> = targets
                    .iter()
                    .copied()
                    .filter(|&j| self.players[j].position > p)
                    .collect();
                let down: Vec<_> = targets
                    .iter()
                    .copied()
                    .filter(|&j| self.players[j].position < p)
                    .collect();
                let pool = match biased_direction(p, !up.is_empty(), !down.is_empty(), rng(0, 99)) {
                    Some(true) => &up,
                    Some(false) => &down,
                    None => &targets,
                };
                if let Some(&j) = pool.choose(&mut OsRng) {
                    let q = self.players[j].position;
                    // Both positions change before either landing resolves.
                    self.step(i, q, "Swap");
                    self.step(j, p, "Swap");
                    if q > 0 {
                        self.players[i].locked = false
                    }
                    if p > 0 {
                        self.players[j].locked = false
                    }
                    if p != q {
                        self.landing(i, false);
                        self.landing(j, false);
                    }
                } else if self.players.iter().enumerate().any(|(j, target)| j != i && target.active() && target.anchor && (self.players[i].locked || !target.locked)) {
                    self.effect_note(i, "anchor", "swap-blocked", "Swap gagal: target terlindungi Anchor".into());
                } else {
                    self.note("Swap gagal: tidak ada target sah".into())
                }
            }
            "teleport" => {
                let forward: (u8, u8) = (p.saturating_add(1), p.saturating_add(30).min(90));
                let back = (p.saturating_sub(50), p.saturating_sub(1).min(90));
                let f = p < 90 && forward.0 <= forward.1;
                let b = p > 0 && back.0 <= back.1;
                let to = match biased_direction(p, f, b, rng(0, 99)) {
                    Some(true) => Some(rng(forward.0, forward.1)),
                    Some(false) => Some(rng(back.0, back.1)),
                    None => None,
                };
                if let Some(q) = to {
                    if q > 0 {
                        self.players[i].locked = false
                    }
                    self.move_to(i, q, "Teleport")
                }
            }
            "freeze" => {
                let choice =
                    freeze_choice
                        .unwrap_or_else(|| random_freeze_choice(p, rng(0, 99)));
                self.resolve_freeze(i, choice);
            }
            "break-ladders" => self.players[i].break_ladder = self.players[i].break_ladder.max(2),
            "gravity" => {
                if self.players[i].locked {
                    self.note("Gravity: Hardcore Lock masih aktif".into());
                } else {
                    let up_limit = 94u8.saturating_sub(p).min(35);
                    let down_limit = p.min(35);
                    match biased_direction(p, up_limit > 0, down_limit > 0, rng(0, 99)) {
                        Some(true) => self.move_to(i, p + rng(1, up_limit), "Gravity"),
                        Some(false) => self.move_to(i, p - rng(1, down_limit), "Gravity"),
                        None => self.note("Gravity: tidak ada tujuan sah".into()),
                    }
                }
            }
            "land-mine" => {
                let hits = if self.settings.bomb_landing { rng(1, self.settings.bomb_landing_limit) } else { 1 };
                self.bombs.insert(p, Trap { owner_id: self.players[i].id.clone(), armed: false, owner_safe: true, remaining_hits: hits, initial_hits: hits });
                self.note(format!("Land Mine di {p}, durability {hits} (belum armed){}", self.ladder_foot_hint(p)));
            }
            "dash" => {
                if !self.players[i].locked && p < 100 {
                    let room = 100 - p;
                    let (lo, hi) = dash_steps(p);
                    let q = p + rng(lo.min(room), hi.min(room));
                    self.move_to(i, q, "Dash")
                }
            }
            "anchor" => {
                self.players[i].anchor = true;
                self.players[i].anchor_birth = self.players[i].turns;
            }
            "lucky-charm" => self.players[i].charm = self.players[i].charm.max(2),
            "cleanse" => {
                let p = &mut self.players[i];
                p.reverse = 0;
                p.break_ladder = 0;
                p.heavy = 0;
                p.reverse_notice_pending = false;
                p.heavy_notice_pending = false;
                p.freeze = p.freeze.saturating_sub(1);
            }
            _ => {}
        }
        let visual = self.public_effect_state();
        if item == "freeze" && self.players[i].freeze > freeze_before {
            if let Some(frame) = self.recent_frames.iter_mut().find(|f| f.seq == use_seq) {
                if let Some(cue) = frame.effect_cue.as_mut() {
                    cue.origin = "self".into();
                }
                frame.effect_state = Some(visual.clone());
            }
        }
        if let Some(frame) = self.recent_frames.back_mut() {
            frame.effect_state = Some(visual);
        }
    }
    fn resolve_freeze(&mut self, i: usize, choice: &str) {
        if choice == "trap" {
            let p = self.players[i].position;
            if p == 0 || p == 100 || self.freeze_traps.contains_key(&p) {
                self.players[i].freeze = self.players[i].freeze.saturating_add(1).min(2);
                self.note("Freeze Trap: posisi tidak sah; Self Freeze".into())
            } else {
                self.freeze_traps.insert(
                    p,
                    Trap {
                        owner_id: self.players[i].id.clone(),
                        armed: false, owner_safe: true,
                        remaining_hits: 1,
                        initial_hits: 1,
                    },
                );
                self.note(format!("Freeze Trap dipasang di {p}{}", self.ladder_foot_hint(p)));
            }
        } else {
            self.players[i].freeze = self.players[i].freeze.saturating_add(1).min(2);
            self.note("Self Freeze: giliran pribadi berikutnya dilewati".into());
        }
    }
    fn migrate_host(&mut self) {
        if self
            .players
            .iter()
            .any(|p| p.id == self.host_id && p.member() && !p.bot)
        {
            return;
        }
        if let Some(p) = self
            .players
            .iter()
            .filter(|p| p.member() && !p.bot)
            .min_by_key(|p| p.join_order)
        {
            self.host_id = p.id.clone();
            self.note("Host bermigrasi".into());
        }
    }
    pub fn leave(&mut self, i: usize) {
        if i >= self.players.len() || self.players[i].departed {
            return;
        }
        if self.phase == "lobby" {
            let name = self.players[i].profile.nickname.clone();
            self.players.remove(i);
            self.migrate_host();
            self.note(format!("{name} keluar lobby"));
            return;
        }
        let id = self.players[i].id.clone();
        let was_active = self.players[i].active();
        self.players[i].departed = true;
        self.players[i].continuing = false;
        self.arm_traps_at(i, self.players[i].position);
        if was_active && self.phase != "game_over" {
            self.players[i].forfeited = true;
            if !self.forfeit_rank.contains(&id) {
                self.forfeit_rank.push(id.clone())
            }
        }
        self.note(format!("{} keluar room", self.players[i].profile.nickname));
        if self.phase == "game_over" {
            self.try_continue(false);
            return;
        }
        if self.finish_if_last() {
            return;
        }
        self.migrate_host();
        self.queue.retain(|x| x.player != i);
        if self.pending.as_ref().is_some_and(|p| p.player_id == id) {
            self.pending = None;
            self.process_queue();
        } else if i == self.current && self.pending.is_none() {
            self.end_turn();
        }
    }
    pub fn continue_match(&mut self, i: usize) -> Result<(), String> {
        if self.phase != "game_over"
            || self.continue_deadline == 0
            || !self.players[i].member()
            || self.players[i].bot
        {
            return Err("Continue hanya untuk pemain ronde sebelumnya".into());
        }
        if !self.players[i].continuing {
            self.players[i].continuing = true;
            self.note(format!(
                "{} memilih Continue",
                self.players[i].profile.nickname
            ));
        }
        self.try_continue(false);
        Ok(())
    }
    pub fn rematch(&mut self, i: usize) -> Result<(), String> {
        self.continue_match(i)
    }
    fn try_continue(&mut self, expired: bool) {
        if self.phase != "game_over" || self.continue_deadline == 0 {
            return;
        }
        if !expired && self.players.iter().any(|p| p.member() && !p.continuing) {
            return;
        }
        self.players.retain(|p| p.member() && p.continuing);
        if self.human_members() == 0 || self.players.len() < 2 {
            for p in &mut self.players {
                p.departed = true;
                p.continuing = false;
            }
            self.continue_deadline = 0;
            self.note("Room selesai; minimal dua pemain untuk Continue".into());
            return;
        }
        self.phase = "lobby".into();
        self.continued_session = true;
        self.continue_deadline = 0;
        self.deadline = 0;
        self.motion_until_ms = 0;
        self.opening_until_ms = 0;
        self.pending = None;
        self.current = 0;
        self.queue.clear();
        self.rankings.clear();
        self.forfeit_rank.clear();
        for p in &mut self.players {
            p.ready = true;
            p.position = 0;
            p.winner = false;
            p.forfeited = false;
            p.departed = false;
            p.continuing = false;
            p.locked = self.settings.hardcore;
        }
        self.migrate_host();
        self.note("Lobby berikutnya siap · inventory dibawa".into());
    }
    pub fn tick(&mut self, t: u64) {
        if self.phase == "game_over" {
            if self.continue_deadline > 0 && t >= self.continue_deadline {
                self.try_continue(true);
            }
            return;
        }
        if !self
            .players
            .iter()
            .any(|p| p.id == self.host_id && !p.forfeited && t.saturating_sub(p.last_seen) < 60)
        {
            if let Some(p) = self
                .players
                .iter()
                .find(|p| !p.bot && !p.forfeited && t.saturating_sub(p.last_seen) < 45)
            {
                self.host_id = p.id.clone();
                self.note("Host bermigrasi".into());
            }
        }
        if self.phase == "lobby" {
            return;
        }
        if self.phase == "game_over"
            || self.deadline == 0
            || t < self.deadline
            || t.saturating_mul(1000) < self.motion_until_ms
        {
            return;
        }
        if let Some(p) = self.pending.clone() {
            if let Some(i) = self.idx(&p.player_id) {
                let choice = if p.kind == "freeze" {
                    "self"
                } else if self.players[i].inventory.len() < 3 {
                    "keep"
                } else {
                    "discard"
                };
                let _ = self.decide(i, choice);
            }
            return;
        }
        if self.phase == "pre_roll" {
            let i = self.current;
            if !self.players[i].bot && t.saturating_sub(self.players[i].last_seen) > 45 {
                self.players[i].missed_turns += 1;
                if self.players[i].missed_turns >= 3 {
                    self.leave(i);
                    return;
                }
            } else {
                self.players[i].missed_turns = 0
            }
            if self.players[i].bot && self.settings.tactical_inventory {
                let helpful = [
                    "shield",
                    "shield-trap",
                    "swap-place",
                    "teleport",
                    "double-dice",
                    "dash",
                    "anchor",
                    "lucky-charm",
                    "cleanse",
                    "land-mine",
                ];
                if let Some(s) = self.players[i]
                    .inventory
                    .iter()
                    .position(|x| helpful.contains(&x.as_str()) && self.inventory_use_problem(i, x).is_none())
                {
                    let _ = self.use_inventory(i, s);
                    return;
                }
            }
            let _ = self.roll(i);
        }
    }
}
fn draw_item(locked: bool) -> &'static str {
    let mut weights = WEIGHTS.map(|w| w * 2);
    if locked {
        weights[3] = 1;
        weights[4] = 1;
        weights[11] = 0
    }
    let mut x = OsRng.gen_range(0..weights.iter().sum::<u32>());
    for (i, w) in weights.iter().enumerate() {
        if x < *w {
            return ITEMS[i];
        }
        x -= w;
    }
    ITEMS[0]
}

#[cfg(test)]
mod tests {
    use super::*;
    fn profile(i: usize) -> Profile {
        Profile {
            nickname: format!("Player {i}"),
            avatar: AVATARS[i].into(),
            color: COLORS[i].into(),
            shape: SHAPES[i].into(),
        }
    }
    fn room(power: bool, hardcore: bool) -> Room {
        let mut r = Room::new(
            "TEST".into(),
            Settings {
                mode: if power { "powerups" } else { "classic" }.into(),
                max_players: 6,
                hardcore,
                tactical_inventory: false,
                bomb_landing: false,
                bomb_landing_limit: 20,
                bots: 0,
                tempo: Tempo::Relaxed,
                turn_order: TurnOrder::Random,
            },
            maps()[0].clone(),
            Player::new(profile(0), false),
        );
        let mut p = Player::new(profile(1), false);
        p.ready = true;
        r.join(p).unwrap();
        r.start(0).unwrap();
        r
    }
    #[test]
    fn room_nickname_collisions_allocate_unique_suffixes() {
        let mut r = room(false, false);
        r.phase = "lobby".into();
        r.players[0].profile.nickname = "Mochi".into();
        r.players[1].profile.nickname = "Mochi 2".into();
        let mut p = profile(2);
        p.nickname = "mochi".into();
        r.join(Player::new(p, false)).unwrap();
        assert_eq!(r.players.last().unwrap().profile.nickname, "mochi 3");
        let i = r.players.len() - 1;
        let mut edit = r.players[i].profile.clone();
        r.assign_profile(&mut edit, Some(i)).unwrap();
        assert_eq!(edit.nickname, "mochi 3");
        r.players[0].profile.nickname = "あ".repeat(20);
        let mut long = profile(3);
        long.nickname = "あ".repeat(20);
        r.join(Player::new(long, false)).unwrap();
        let assigned = &r.players.last().unwrap().profile.nickname;
        assert_eq!(assigned, &format!("{} 2", "あ".repeat(18)));
        assert_eq!(assigned.chars().count(), 20);
        let mut other = profile(4);
        other.nickname = "MOCHI 2".into();
        r.assign_profile(&mut other, None).unwrap();
        assert_eq!(other.nickname, "MOCHI 2 2");
    }
    #[test]
    fn join_order_host_humans_then_bots_and_legacy_random() {
        let mut r = room(false, false);
        let mut settings = serde_json::to_value(&r.settings).unwrap();
        settings.as_object_mut().unwrap().remove("turnOrder");
        assert_eq!(serde_json::from_value::<Settings>(settings).unwrap().turn_order, TurnOrder::Random);
        r.phase = "lobby".into();
        r.settings.turn_order = TurnOrder::Join;
        // Deliberately scrambled seats: the host and later human join precede bots.
        let host = r.host_id.clone();
        let guest = r.players.iter().find(|p| p.id != host).unwrap().id.clone();
        r.players.retain(|p| p.id == host || p.id == guest);
        let mut bot = Player::new(profile(2), true); bot.ready = true; r.join(bot).unwrap();
        let mut late = Player::new(profile(3), false); late.ready = true; let late_id=late.id.clone(); r.join(late).unwrap();
        let host_idx=r.idx(&host).unwrap();
        let started=now_ms(); r.start(host_idx).unwrap();
        assert_eq!(r.players[0].id,host); assert_eq!(r.players[1].id,guest); assert_eq!(r.players[2].id,late_id); assert!(r.players[3].bot);
        assert_eq!(r.current,0); assert!(r.opening_until_ms>=started+TURN_ORDER_INTRO_MS);
        assert_eq!(r.motion_until_ms,r.opening_until_ms);
        assert!(r.deadline>=now()+32);
        r.end_turn(); assert_eq!(r.players[r.current].id,guest);
        r.end_turn(); assert_eq!(r.players[r.current].id,late_id);
        // Random still chooses all seats, not just the first human, with a
        // server shuffle for each fresh start. Check a set of non-flaky runs.
        r.settings.turn_order=TurnOrder::Random;
        let mut orders=HashSet::new();
        for _ in 0..16 {r.phase="lobby".into();r.players.iter_mut().for_each(|p|p.ready=true); let i=r.idx(&host).unwrap();r.start(i).unwrap();orders.insert(r.players.iter().map(|p|p.id.clone()).collect::<Vec<_>>());}
        assert!(orders.len()>1);
    }
    #[test]
    fn shared_motion_timeline_and_private_ack() {
        let mut r = room(false, false);
        let current = r.current;
        let viewer = r.players[current].id.clone();
        let other = r.players[(current + 1) % 2].id.clone();
        let start = now_ms();
        r.roll_inner(current, Some(4));
        let a = r.snapshot_for(&viewer);
        let b = r.snapshot_for(&other);
        assert_eq!(a["recentFrames"], b["recentFrames"]);
        let frames = &r.recent_frames;
        let first = frames
            .iter()
            .find(|f| f.roll_number == 1 && f.motion.is_some())
            .unwrap();
        let dice = first.motion.unwrap();
        assert!(dice.start_at_ms >= start + ROLL_LEAD_MS);
        assert_eq!(dice.duration_ms, 1120);
        let movement = frames
            .iter()
            .find(|f| f.movement.is_some())
            .unwrap()
            .motion
            .unwrap();
        assert!(movement.start_at_ms >= dice.start_at_ms + dice.duration_ms);
        assert!(r.motion_until_ms >= movement.start_at_ms + movement.duration_ms);
        r.players[current]
            .action_ids
            .push_back("private-action".into());
        r.players[current].action_receipt = Some(RewardReceipt {
            outcome: "kept".into(),
            item: "sealed".into(),
            source: "Lucky".into(),
            number: 1,
            remaining: 0,
            detail: "Inventory 1/3".into(),
        });
        assert_eq!(r.snapshot_for(&viewer)["ackActionId"], "private-action");
        assert_eq!(
            r.snapshot_for(&viewer)["ackRewardReceipt"]["item"],
            "sealed"
        );
        assert!(r.snapshot_for(&other)["ackActionId"].is_null());
        assert!(r.snapshot_for(&other)["ackRewardReceipt"].is_null());
    }
    #[test]
    fn all_powerups_announce_before_movement() {
        for item in ITEMS {
            let mut r = room(true, false);
            let i = r.current;
            r.players[i].position = 40;
            r.players[(i + 1) % 2].position = 61;
            r.map.snakes.clear();
            r.map.ladders.clear();
            r.motion_until_ms = 0;
            let seq = r.version;
            r.acted = true; // reward after the first roll: deferred Double Dice
            r.apply_item(i, item, Some("trap"));
            let frames: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > seq).collect();
            let notice = frames.first().unwrap();
            if ["double-dice", "reverse-dice", "heavy-dice"].contains(&item) {
                let ending = match item {
                    "double-dice" => "menyiapkan Double Dice untuk giliran berikutnya",
                    "reverse-dice" => "menyiapkan Reverse Dice untuk roll berikutnya",
                    _ => "menyiapkan Heavy Dice untuk roll berikutnya",
                };
                assert!(notice.text.ends_with(ending));
                assert!(notice.motion.is_none() && notice.effect_cue.is_none());
                continue;
            }
            assert!(
                notice.text.ends_with(&format!(" menggunakan {item}")),
                "{item}"
            );
            let timing = notice.motion.unwrap();
            let expected = if INSTANT_NOTICE_ITEMS.contains(&item) {
                INSTANT_EFFECT_NOTICE_MS
            } else {
                EFFECT_NOTICE_MS
            };
            assert_eq!(timing.duration_ms, expected, "{item}");
            for move_frame in frames.iter().filter(|f| f.movement.is_some()) {
                assert!(
                    move_frame.motion.unwrap().start_at_ms
                        >= timing.start_at_ms + timing.duration_ms,
                    "{item}"
                );
            }
            assert!(r.motion_until_ms >= timing.start_at_ms + timing.duration_ms);
        }
    }
    #[test]
    fn simultaneous_swap_uses_one_shared_time_window() {
        let mut r = room(true, false);
        let a = r.players[0].id.clone();
        let b = r.players[1].id.clone();
        r.record_event(
            "swap a".into(),
            Some(Movement {
                player_id: a,
                from: 15,
                to: 35,
                source: "Swap".into(),
            }),
        );
        let first = r.recent_frames.back().unwrap().motion.unwrap();
        let end = r.motion_until_ms;
        r.record_event(
            "swap b".into(),
            Some(Movement {
                player_id: b,
                from: 35,
                to: 15,
                source: "Swap".into(),
            }),
        );
        let second = r.recent_frames.back().unwrap().motion.unwrap();
        assert_eq!(first.start_at_ms, second.start_at_ms);
        assert_eq!(first.duration_ms, second.duration_ms);
        assert_eq!(end, r.motion_until_ms);
    }
    #[test]
    fn maps_valid() {
        for m in maps() {
            m.validate().unwrap()
        }
        let mut m = maps()[0].clone();
        m.ladders.insert(1, 2);
        m.snakes.insert(2, 1);
        assert!(m.validate().is_err());
    }
    #[test]
    fn limits() {
        let mut r = room(false, false);
        r.phase = "lobby".into();
        for i in 2..6 {
            r.join(Player::new(profile(i), false)).unwrap()
        }
        assert!(r.join(Player::new(profile(0), false)).is_err());
    }
    #[test]
    fn hardcore() {
        let mut r = room(false, true);
        let i = r.current;
        r.roll_inner(i, Some(6));
        assert_eq!(r.players[i].position, 0);
        r.roll_inner(r.current, Some(6));
        r.roll_inner(r.current, Some(1));
        assert_eq!(r.players[i].position, 1);
        assert!(!r.players[i].locked);
    }
    #[test]
    fn exact_and_winner() {
        let mut r = room(false, false);
        let i = r.current;
        r.players[i].position = 98;
        r.roll_inner(i, Some(6));
        assert_eq!(r.players[i].position, 98);
        r.roll_inner(r.current, Some(1));
        r.roll_inner(i, Some(2));
        assert!(r.players[i].winner);
        assert_eq!(r.players[i].position, 100);
        r.move_to(i, 20, "test");
        assert_eq!(r.players[i].position, 100)
    }
    #[test]
    fn trap_public_counters_follow_owner_departure_and_actual_hits() {
        let mut r = room(true, false);
        let i = r.current;
        let j = (i + 1) % 2;
        let owner = r.players[i].id.clone();
        let viewer = r.players[j].id.clone();
        r.map.snakes.clear();
        r.map.ladders.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        r.boxes.clear();
        r.players[i].position = 40;
        r.players[j].position = 39;
        r.bombs.insert(
            40,
            Trap {
                owner_id: owner.clone(),
                armed: false, owner_safe: true,
                remaining_hits: 2,
                initial_hits: 2,
            },
        );
        // Opponent can trigger an unarmed trap without releasing its owner.
        r.move_to(j, 40, "dice");
        assert_eq!(r.players[j].position, 30);
        assert_eq!(r.snapshot_for(&viewer)["bombs"]["40"]["remainingHits"], 1);
        assert!(r.bombs[&40].armed && r.bombs[&40].owner_safe);
        r.step(i, 41, "dice");
        assert!(r.bombs[&40].armed && !r.bombs[&40].owner_safe);
        r.move_to(j, 40, "dice");
        assert_eq!(r.players[j].position, 30);
        assert!(!r.bombs.contains_key(&40));
        // Freeze trap can also hit the opponent before owner departure.
        r.players[i].position = 45;
        r.resolve_freeze(i, "trap");
        assert!(!r.freeze_traps[&45].armed);
        r.move_to(j, 45, "Dash");
        assert_eq!(r.players[j].freeze, 1);
        assert!(!r.freeze_traps.contains_key(&45));
        r.players[i].shield = 2;
        r.friendly_fire = 4;
        let before_turn = r.turn;
        r.end_turn();
        // A turn without a completed roll does not spend a protection charge.
        assert_eq!(r.players[i].shield, 2);
        // Neither ending this turn without a roll nor the other player's
        // skipped opportunity spends a global Friendly Fire roll.
        assert_eq!(r.players[j].freeze, 0);
        assert_eq!(r.turn, before_turn + 2);
        assert_eq!(r.friendly_fire, 4);
    }
    #[test]
    fn opponent_roll_arms_traps_at_dice_stop_without_releasing_owner() {
        let mut r = room(true, false); clear_timing_fixture(&mut r);
        let i = r.current; let j = (i + 1) % 2;
        r.players[i].position = 99; r.players[j].position = 98;
        r.apply_item(i, "land-mine", None);
        r.bombs.get_mut(&99).unwrap().remaining_hits = 3;
        r.resolve_freeze(i, "trap");
        r.current = j;
        let before = r.version;
        r.roll_inner(j, Some(1)); discard_incidental_rewards(&mut r);
        let dice = r.recent_frames.iter().find(|f| f.seq > before && f.text.ends_with("roll 1")).unwrap();
        let board = dice.board_items.as_ref().unwrap();
        assert!(board.bombs[&99].armed && board.bombs[&99].owner_safe);
        assert!(board.freeze_traps[&99].armed && board.freeze_traps[&99].owner_safe);
        assert_eq!(r.players[j].position, 89);
        assert_eq!(r.players[i].position, 99);
        assert_eq!(r.bombs[&99].remaining_hits, 2);
        assert!(r.bombs[&99].owner_safe);
        r.players[i].freeze = 1; r.current = j; r.end_turn();
        assert!(r.bombs[&99].owner_safe, "skipping is not rolling");
        r.current = i;
        r.roll_inner(i, Some(2)); discard_incidental_rewards(&mut r);
        assert_eq!(r.players[i].position, 89);
        assert_eq!(r.bombs[&99].remaining_hits, 1);
        assert!(!r.bombs[&99].owner_safe && !r.freeze_traps[&99].owner_safe);
    }
    #[test]
    fn lucky_check_is_timed_without_popup_and_anchor_failure_has_notice() {
        let mut r = room(true, false); clear_timing_fixture(&mut r);
        let i = r.current; let j = (i + 1) % 2;
        r.players[i].position = 40; r.players[j].position = 25;
        r.apply_item(j, "anchor", None);
        let before = r.version;
        r.apply_item(i, "swap-place", None);
        let f = r.recent_frames.iter().find(|f| f.seq > before && f.text == "Swap gagal: target terlindungi Anchor").unwrap();
        assert_eq!(f.effect_cue.as_ref().unwrap().origin, "swap-blocked");
        assert!(f.motion.is_some()); assert_eq!(r.players[i].position, 40);
        r.apply_item(i, "lucky-charm", None);
        let before = r.version;
        r.roll_inner(i, Some(2)); discard_incidental_rewards(&mut r);
        let walk = r.recent_frames.iter().find(|f| f.seq > before && f.movement.as_ref().is_some_and(|m| m.source == "dice")).unwrap();
        let check = r.recent_frames.iter().find(|f| f.seq > before && f.text == "Lucky Charm: peluang hadiah diperiksa").unwrap();
        assert!(check.seq > walk.seq);
        let w = walk.motion.unwrap(); let c = check.motion.unwrap();
        assert!(c.start_at_ms >= w.start_at_ms+w.duration_ms+w.settle_ms);
        assert_eq!(c.duration_ms, 260);
        assert_eq!(check.effect_cue.as_ref().unwrap().origin, "roll-check");
        assert_eq!(r.players[i].charm, 1);
    }
    #[test]
    fn owner_overshoot_arms_and_triggers_on_the_same_roll() {
        let mut r = room(true, false);
        r.settings.tactical_inventory = true;
        r.map.snakes.clear();
        r.map.ladders.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        let i = r.current;
        let j = (i + 1) % 2;
        let owner = r.players[i].id.clone();
        let viewer = r.players[j].id.clone();
        r.players[i].position = 99;
        r.players[j].position = 98;
        r.apply_item(i, "land-mine", None);
        r.resolve_freeze(i, "trap");
        assert!(!r.bombs[&99].armed && !r.freeze_traps[&99].armed);
        // No opponent touches the traps in this specific owner-overshoot case.
        assert_eq!(r.players[j].position, 98);
        assert!(!r.bombs[&99].armed && !r.freeze_traps[&99].armed);
        let discard = |r: &mut Room| {
            while let Some(pending) = &r.pending {
                let recipient = r.idx(&pending.player_id).unwrap();
                r.decide(recipient, "discard").unwrap();
            }
        };
        r.players[i].extra = 1;
        let before = r.roll_number;
        let seq = r.version;
        assert!(r.can_roll(i));
        r.roll_inner(i, Some(2));
        discard(&mut r);
        assert_eq!(r.roll_number, before + 1);
        assert_eq!(r.players[i].position, 89);
        assert_eq!(r.players[i].freeze, 0);
        assert_eq!(r.players[i].traps, 1);
        assert!(!r.bombs.contains_key(&99) && r.freeze_traps[&99].armed);
        let public = r.snapshot_for(&viewer);
        assert!(public["bombs"]["99"].is_null());
        assert_eq!(public["freezeTraps"]["99"]["armed"], true);
        let frames: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > seq).collect();
        let roll = frames.iter().find(|f| f.text.ends_with("roll 2")).unwrap();
        let overshoot = frames.iter().find(|f| f.text.starts_with("Overshoot")).unwrap();
        assert!(roll.board_items.as_ref().is_none_or(|items| !items.bombs[&99].armed && !items.freeze_traps[&99].armed));
        let items = overshoot.board_items.as_ref().unwrap();
        assert!(items.bombs[&99].armed && items.freeze_traps[&99].armed);
        assert!(overshoot.positions.iter().any(|(id, pos)| id == &owner && *pos == 99));
        // Both the hit and the recoil belong to the very first overshoot;
        // the die settles, the trap visibly arms, then the explosion/recoil sync.
        assert_eq!(frames.iter().filter(|f| f.movement.is_some()).count(), 1);
        let hit = frames.iter().find(|f| f.text.starts_with("Land Mine meledak")).unwrap();
        let movement = frames.iter().find(|f| f.movement.as_ref().is_some_and(|m| m.source == "Land Mine")).unwrap();
        assert!(overshoot.seq < hit.seq && hit.seq < movement.seq);
        let die_motion = roll.motion.unwrap();
        assert!(hit.motion.unwrap().start_at_ms >= die_motion.start_at_ms + die_motion.duration_ms + MINE_CONTACT_MS);
        assert_eq!(hit.motion.unwrap().start_at_ms, movement.motion.unwrap().start_at_ms);
        r.move_to(j, 99, "dice");
        assert_eq!(r.players[j].freeze, 1);
        assert!(!r.freeze_traps.contains_key(&99));
    }
    #[test]
    fn frozen_skipped_turn_neither_arms_nor_triggers_traps() {
        let mut r = room(true, false);
        r.settings.tactical_inventory = true;
        r.map.snakes.clear();
        r.map.ladders.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        let i = r.current;
        let j = (i + 1) % 2;
        r.players[i].position = 99;
        r.apply_item(i, "land-mine", None);
        r.resolve_freeze(i, "trap");
        r.players[i].freeze = 1;
        r.current = j;
        let before = r.roll_number;
        r.end_turn();
        assert_eq!(r.current, j);
        assert_eq!(r.roll_number, before);
        assert_eq!(r.players[i].position, 99);
        assert_eq!(r.players[i].freeze, 0);
        assert_eq!(r.players[i].skipped, 1);
        assert!(!r.bombs[&99].armed && !r.freeze_traps[&99].armed);
        assert_eq!(r.players[i].traps, 0);
        // On the next actual personal turn a roll has the agreed effect.
        r.end_turn();
        assert_eq!(r.current, i);
        r.roll_inner(i, Some(2));
        assert_eq!(r.players[i].position, 89);
        assert_eq!(r.players[i].traps, 1);
        assert!(r.freeze_traps[&99].armed);
    }
    #[test]
    fn stationary_freeze_arms_then_hits_on_all_overshoot_tiles() {
        for p in 95..=99 {
            let mut r = room(true, false);
            r.settings.tactical_inventory = true;
            r.map.snakes.clear();
            r.map.ladders.clear();
            r.boxes.clear();
            r.bombs.clear();
            r.freeze_traps.clear();
            let i = r.current;
            let j = (i + 1) % 2;
            r.players[i].position = p;
            r.players[j].position = p;
            r.resolve_freeze(i, "trap");
            r.players[i].extra = 1;
            r.friendly_fire = 5;
            // A stationary trap activation/hit is not a new collision or
            // gift pickup (unlike actual movement to another tile).
            r.boxes.push(p);
            for d in [6, 6] {
                assert!(r.can_roll(i));
                r.roll_inner(i, Some(d));
                while let Some(pending) = &r.pending {
                    let recipient = r.idx(&pending.player_id).unwrap();
                    r.decide(recipient, "discard").unwrap();
                }
                assert_eq!(r.players[i].freeze, 1);
                assert_eq!(r.players[i].traps, 1);
                assert!(!r.freeze_traps.contains_key(&p));
            }
            assert_eq!(r.players[i].position, p);
            assert_eq!(r.players[j].position, p);
            assert_eq!(r.players[i].freeze, 1);
            assert_eq!(r.players[i].traps, 1);
            assert!(!r.freeze_traps.contains_key(&p));
            assert_eq!(r.players[j].traps, 0);
            assert_eq!(r.friendly_fire, 3);
            assert!(r.boxes.contains(&p));
        }
    }
    #[test]
    fn moving_away_arms_public_trap_without_hitting_owner() {
        for freeze in [false, true] {
            let mut r = room(true, false);
            r.settings.tactical_inventory = true;
            r.map.snakes.clear();
            r.map.ladders.clear();
            r.boxes.clear();
            r.bombs.clear();
            r.freeze_traps.clear();
            let i = r.current;
            let j = (i + 1) % 2;
            r.players[i].position = 96;
            r.players[j].position = 95;
            if freeze { r.resolve_freeze(i, "trap"); } else { r.apply_item(i, "land-mine", None); }
            // Ordinary movement is a departure, not a stationary re-landing.
            r.roll_inner(i, Some(1));
            while let Some(pending) = &r.pending {
                let recipient = r.idx(&pending.player_id).unwrap();
                r.decide(recipient, "discard").unwrap();
            }
            assert_eq!(r.players[i].position, 97);
            assert_eq!(r.players[i].traps, 0);
            let armed = if freeze { r.freeze_traps[&96].armed } else { r.bombs[&96].armed };
            assert!(armed);
            r.roll_inner(j, Some(1));
            if freeze {
                assert_eq!(r.players[j].position, 96);
                assert_eq!(r.players[j].freeze, 1);
                assert!(!r.freeze_traps.contains_key(&96));
            } else {
                assert_eq!(r.players[j].position, 86);
                assert!(!r.bombs.contains_key(&96));
            }
        }
    }
    #[test]
    fn stationary_roll_hits_old_and_new_traps_with_one_shield_charge() {
        let mut r = room(true, false);
        r.settings.tactical_inventory = true;
        r.map.snakes.clear();
        r.map.ladders.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        let i = r.current;
        let j = (i + 1) % 2;
        r.players[i].position = 97;
        r.players[j].position = 97;
        r.players[i].trap_shield = 2;
        r.bombs.insert(97, Trap {owner_id: r.players[j].id.clone(), armed: true, owner_safe: false, remaining_hits: 2, initial_hits: 2});
        r.resolve_freeze(i, "trap");
        // Both the old mine and the newly armed ice act on the first roll.
        // Shield Trap covers the whole resolution and spends one charge.
        r.players[i].extra = 1;
        r.roll_inner(i, Some(5));
        while let Some(pending) = &r.pending {
            let recipient = r.idx(&pending.player_id).unwrap();
            r.decide(recipient, "discard").unwrap();
        }
        assert_eq!(r.players[i].position, 97);
        assert_eq!(r.players[i].traps, 2);
        assert_eq!(r.players[i].trap_shield, 1);
        assert_eq!(r.bombs[&97].remaining_hits, 1);
        assert!(!r.freeze_traps.contains_key(&97));
        assert_eq!(r.players[i].freeze, 0);
        // The remaining armed mine is blocked again and its final hit removes it.
        r.roll_inner(i, Some(5));
        while let Some(pending) = &r.pending {
            let recipient = r.idx(&pending.player_id).unwrap();
            r.decide(recipient, "discard").unwrap();
        }
        assert_eq!(r.players[i].position, 97);
        assert_eq!(r.players[i].traps, 3);
        assert_eq!(r.players[i].trap_shield, 0);
        assert_eq!(r.players[i].freeze, 0);
        assert!(!r.bombs.contains_key(&97) && !r.freeze_traps.contains_key(&97));
    }
    #[test]
    fn hardcore_failed_roll_rotates_rail_before_next_player_unlocks() {
        let mut r = room(false, true);
        let i = r.current;
        let j = (i + 1) % 2;
        let first = r.players[i].id.clone();
        let second = r.players[j].id.clone();
        r.map.snakes.clear();
        r.map.ladders.clear();
        assert!(r.players[i].locked && r.players[j].locked);
        let before = r.version;
        r.roll_inner(i, Some(3));
        r.extend_motion_deadline(before, true);
        assert_eq!(r.players[i].position, 0);
        assert!(r.players[i].locked);
        assert_eq!(r.current, j);
        let dice = r.recent_frames.iter().find(|f| f.seq > before && f.text.ends_with("roll 3")).unwrap();
        let rotation = r.recent_frames.iter().find(|f| f.seq > before && f.text.starts_with("Giliran ")).unwrap();
        assert_eq!(dice.current_id.as_ref(), Some(&first));
        assert_eq!(rotation.current_id.as_ref(), Some(&second));
        let dice_motion = dice.motion.unwrap();
        let rail = rotation.motion.unwrap();
        assert!(rail.start_at_ms >= dice_motion.start_at_ms + dice_motion.duration_ms);
        assert_eq!(rail.duration_ms, RAIL_LEAD_MS + 2 * RAIL_ROTATE_MS + RAIL_HOP_MS + RAIL_GAP_MS);
        assert!(r.deadline * 1000 >= rail.start_at_ms + rail.duration_ms);
        let before_second = r.version;
        r.roll_inner(j, Some(1));
        assert_eq!(r.players[j].position, 1);
        assert!(!r.players[j].locked);
        let frames: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > before_second).collect();
        let roll = frames.iter().find(|f| f.text.ends_with("roll 1")).unwrap();
        let unlocked = frames.iter().find(|f| f.text.contains("membuka Hardcore Lock")).unwrap();
        let is_locked = |f: &Frame| f.effect_state.as_ref().unwrap()["players"].as_array().unwrap().iter().find(|p| p["id"] == second).unwrap()["locked"].as_bool().unwrap();
        assert!(is_locked(roll));
        assert!(!is_locked(unlocked));
        assert!(roll.seq < unlocked.seq);
        assert!(frames.iter().any(|f| f.movement.as_ref().is_some_and(|m| m.player_id == second && m.from == 0 && m.to == 1)));
        // The actor who entered tile 1 is no longer a waiting pawn.
        assert!(frames.iter().filter(|f| f.text.starts_with("Giliran ")).all(|f| f.motion.is_none()));
    }
    #[test]
    fn hardcore_bonus_roll_failure_does_not_rotate_same_turn() {
        let mut r = room(true, true);
        r.settings.tactical_inventory = true;
        let i = r.current;
        r.players[i].extra = 1;
        let before = r.version;
        r.roll_inner(i, Some(2));
        while let Some(pending) = &r.pending {
            let recipient = r.idx(&pending.player_id).unwrap();
            r.decide(recipient, "discard").unwrap();
        }
        assert_eq!(r.current, i);
        assert!(r.players[i].locked && r.players[i].position == 0);
        assert!(!r.recent_frames.iter().any(|f| f.seq > before && f.text.starts_with("Giliran ")));
    }
    #[test]
    fn ordinary_roll_can_return_via_snake_to_newly_armed_trap() {
        let mut r = room(true, false);
        r.settings.tactical_inventory = true;
        r.map.snakes.clear();
        r.map.ladders.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        let i = r.current;
        r.players[i].position = 40;
        r.map.snakes.insert(43, 40);
        r.apply_item(i, "land-mine", None);
        r.roll_inner(i, Some(3));
        assert_eq!(r.players[i].position, 30);
        assert_eq!(r.players[i].traps, 1);
        assert!(!r.bombs.contains_key(&40));
    }
    #[test]
    fn shield_and_mine() {
        let mut r = room(true, false);
        let i = r.current;
        let j = (i + 1) % 2;
        r.players[i].position = 17;
        r.players[i].shield = 2;
        r.apply_item(i, "land-mine", None);
        assert!(!r.bombs.contains_key(&17));
        r.players[i].position = 40;
        r.apply_item(i, "land-mine", None);
        assert!(!r.bombs[&40].armed);
        r.move_to(i, 42, "Dash");
        assert!(r.bombs[&40].armed);
        r.move_to(j, 40, "dice");
        assert_eq!(r.players[j].position, 30);
        assert!(!r.bombs.contains_key(&40));
    }
    #[test]
    fn new_items() {
        let mut r = room(true, false);
        let i = r.current;
        let j = (i + 1) % 2;
        clear_timing_fixture(&mut r);
        r.players[i].position = 90;
        r.apply_item(i, "dash", None);
        assert!((92..=94).contains(&r.players[i].position));
        r.players[j].position = 50;
        r.players[j].anchor = true;
        let before = r.players[i].position;
        r.apply_item(i, "swap-place", None);
        assert_eq!(r.players[i].position, before);
        r.apply_item(i, "lucky-charm", None);
        r.apply_item(i, "heavy-dice", None);
        r.players[i].reverse = 2;
        r.players[i].freeze = 2;
        r.apply_item(i, "cleanse", None);
        assert_eq!(
            (
                r.players[i].charm,
                r.players[i].heavy,
                r.players[i].reverse,
                r.players[i].freeze
            ),
            (2, 0, 0, 1)
        );
    }
    #[test]
    fn self_freeze_and_double_dice_defer_to_personal_turn() {
        let mut r = room(true, false);
        let i = r.current;
        r.players[i].position = 10;
        r.apply_item(i, "freeze", Some("self"));
        r.acted = true; // post-roll reward, still queue through the skipped turn
        r.apply_item(i, "double-dice", None);
        r.process_queue();
        assert!(r.can_roll(i));
        assert_eq!(r.players[i].extra, 0);
        assert_eq!(r.players[i].extra_next, 1);
        assert_eq!(r.players[i].freeze, 1);
        let previous = r.players[i].turns;
        r.end_turn();
        assert_ne!(r.current, i);
        r.end_turn(); // i's frozen turn is skipped automatically
        assert_ne!(r.current, i);
        assert_eq!(r.players[i].skipped, 1);
        assert_eq!(r.players[i].turns, previous + 1);
        assert_eq!(r.players[i].extra_next, 1);
        r.end_turn();
        assert_eq!(r.current, i);
        assert_eq!(r.players[i].extra, 1);
        assert_eq!(r.players[i].extra_next, 0);
    }
    #[test]
    fn double_dice_notifies_once_after_main_roll_not_per_bonus() {
        let mut r = room(true, false);
        let i = r.current;
        let id = r.players[i].id.clone();
        let before = r.version;
        // A pair of items acquired after a roll, before a pending frozen
        // turn, is retained. Use/queue frames are history only.
        r.acted = true;
        r.apply_item(i, "double-dice", None);
        r.apply_item(i, "double-dice", None);
        r.apply_item(i, "freeze", Some("self"));
        assert_eq!(r.players[i].extra_next, 2);
        assert_eq!(r.players[i].extra, 0);
        let queued: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > before && f.text.contains("menyiapkan Double Dice")).collect();
        assert_eq!(queued.len(), 2);
        assert!(queued.iter().all(|f| f.motion.is_none() && f.effect_cue.is_none()));
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).count(), 0);
        r.end_turn();
        r.end_turn(); // Freeze consumes this player's next opportunity.
        assert_ne!(r.current, i);
        assert_eq!(r.players[i].skipped, 1);
        assert_eq!(r.players[i].extra_next, 2);
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).count(), 0);
        r.end_turn();
        assert_eq!(r.current, i);
        assert_eq!(r.players[i].extra, 2);
        assert_eq!(r.players[i].extra_next, 0);
        assert!(!r.players[i].extra_ready);
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).count(), 0);

        // Deterministically finish each of the three roll resolutions, without
        // relying on random Mystery Box rolls or potential chain movement.
        for expected in [1, 0] {
            r.resume_roll = true;
            r.process_queue();
            assert_eq!(r.current, i);
            assert!(r.can_roll(i));
            assert_eq!(r.players[i].extra, expected);
            assert!(r.players[i].extra_ready);
        }
        let activation = r.recent_frames.iter().find(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).unwrap();
        assert_eq!(activation.motion.unwrap().duration_ms, EFFECT_NOTICE_MS);
        assert_eq!(activation.effect_cue.as_ref().unwrap().item, "double-dice");
        assert_eq!(activation.effect_cue.as_ref().unwrap().player_id, id);
        assert_eq!(activation.effect_state.as_ref().unwrap()["players"][i]["extra"], 1);
        assert_eq!(activation.effect_state.as_ref().unwrap()["players"][i]["extraReady"], true);
        r.resume_roll = true;
        r.process_queue();
        assert_ne!(r.current, i);
        assert!(!r.players[i].extra_ready);
        let events: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > before).collect();
        assert_eq!(events.iter().filter(|f| f.text == DOUBLE_DICE_ACTIVATION).count(), 1);
        let available: Vec<_> = events.iter().filter(|f| f.text == "Roll tambahan Double Dice tersedia").collect();
        assert_eq!(available.len(), 2);
        assert!(available.iter().all(|f| f.motion.is_none() && f.effect_cue.is_none()));
        assert_eq!(r.players[i].extra, 0);
    }
    fn clear_timing_fixture(r: &mut Room) {
        r.settings.tactical_inventory = true;
        r.map.ladders.clear(); r.map.snakes.clear(); r.boxes.clear();
        r.bombs.clear(); r.freeze_traps.clear();
    }
    fn discard_incidental_rewards(r: &mut Room) {
        while let Some(p) = r.pending.clone() {
            let recipient = r.idx(&p.player_id).unwrap();
            r.decide(recipient, "discard").unwrap();
        }
    }
    #[test]
    fn double_dice_pre_first_roll_inventory_and_tile_reward_same_turn() {
        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        let i = r.current;
        let before = r.version;
        r.players[i].inventory = vec!["double-dice".into(), "double-dice".into()];
        let receipt = r.use_inventory(i, 0).unwrap();
        assert!(receipt.detail.contains("roll utama"));
        assert!(r.can_roll(i));
        assert_eq!((r.players[i].extra, r.players[i].extra_next), (1, 0));
        r.use_inventory(i, 0).unwrap();
        assert_eq!((r.players[i].extra, r.players[i].extra_next), (2, 0));
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).count(), 0);
        assert!(!r.players[i].extra_ready);
        r.players[i].position = 35;
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        assert_eq!(r.current, i);
        assert_eq!(r.players[i].extra, 1);
        assert!(r.players[i].extra_ready);
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).count(), 1);
        // A separate inventory activation before a bonus is post-first-roll.
        r.players[i].inventory.push("double-dice".into());
        let receipt = r.use_inventory(i, 0).unwrap();
        assert!(receipt.detail.contains("berikutnya"));
        assert_eq!((r.players[i].extra, r.players[i].extra_next), (1, 1));
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        assert_eq!(r.current, i); assert_eq!(r.players[i].extra, 0);
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        assert_ne!(r.current, i); assert_eq!(r.players[i].extra_next, 1);

        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        let i = r.current;
        r.players[i].position = 91; r.boxes = vec![93, 94, 95];
        r.players[i].inventory.push("dash".into());
        r.use_inventory(i, 0).unwrap();
        let landed = r.players[i].position;
        assert!((93..=95).contains(&landed));
        assert_eq!(r.boxes.len(),2);
        assert!(!r.boxes.contains(&landed));
        assert_eq!(r.pending.as_ref().unwrap().source, "Board");
        assert!(!r.acted && r.roll_number == 0);
        // Pin the RNG reward in this private engine-only fixture.
        r.pending.as_mut().unwrap().item = "double-dice".into();
        let receipt = r.decide(i, "use").unwrap();
        assert!(receipt.detail.contains("roll utama"));
        assert_eq!((r.players[i].extra, r.players[i].extra_next), (1, 0));
        assert_eq!(r.roll_number, 0); assert!(r.can_roll(i));
        r.apply_item(i, "freeze", Some("self"));
        assert!(r.can_roll(i)); assert_eq!(r.players[i].freeze, 1);
        let j = (i + 1) % 2;
        r.apply_item(j, "double-dice", None);
        assert_eq!((r.players[j].extra, r.players[j].extra_next), (0, 1));
    }
    #[test]
    fn double_dice_waits_for_main_chain_and_reward_before_activation() {
        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        let i = r.current;
        r.players[i].position = 20;
        r.map.snakes.insert(22, 12);
        r.map.ladders.insert(12, 30);
        r.boxes = vec![30];
        r.apply_item(i, "double-dice", None);
        let before = r.version;
        r.roll_inner(i, Some(2));
        assert_eq!(r.players[i].position, 30);
        assert!(r.pending.is_some());
        assert!(!r.players[i].extra_ready);
        assert!(r.recent_frames.iter().filter(|f| f.seq > before).all(|f| f.text != DOUBLE_DICE_ACTIVATION && f.effect_state.as_ref().unwrap()["players"][i]["extraReady"] == false));
        let arrival = r.recent_frames.iter().filter(|f| f.seq > before).filter_map(|f| f.motion).map(|m| m.start_at_ms + m.duration_ms + m.settle_ms).max().unwrap();
        discard_incidental_rewards(&mut r);
        let activation = r.recent_frames.iter().find(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).unwrap();
        assert!(activation.motion.unwrap().start_at_ms >= arrival);
        assert_eq!(activation.effect_state.as_ref().unwrap()["players"][i]["extraReady"], true);
        assert_eq!(r.players[i].extra, 0);
        assert!(r.players[i].extra_ready && r.can_roll(i));
        r.roll_inner(i, Some(1));
        discard_incidental_rewards(&mut r);
        assert_ne!(r.current, i);
        assert!(!r.players[i].extra_ready);
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > before && f.text == DOUBLE_DICE_ACTIVATION).count(), 1);
    }
    #[test]
    fn break_ladders_consumes_roll_or_independent_block_once_per_resolution() {
        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        let i = r.current;
        let j = (i + 1) % 2;
        r.map.ladders.insert(20, 50);
        r.map.ladders.insert(10, 25);
        r.map.snakes.insert(30, 20);
        r.bombs.insert(20, Trap { owner_id: r.players[j].id.clone(), armed: true, owner_safe: false, remaining_hits: 1, initial_hits: 1 });
        r.players[i].position = 15;
        let before = r.version;
        r.players[i].inventory.push("break-ladders".into());
        r.use_inventory(i, 0).unwrap();
        assert_eq!(r.players[i].break_ladder, 2);
        let activation = r.recent_frames.iter().find(|f|f.seq>before && f.text.ends_with("menggunakan break-ladders")).unwrap();
        assert_eq!(activation.effect_cue.as_ref().unwrap().origin, "notice");
        assert!(activation.motion.is_some());
        // No ladder: a standalone movement consumes nothing.
        r.move_to(i,18,"Dash"); assert_eq!(r.players[i].break_ladder,2);
        // Dash hits ladder 20, mine sends it to ladder 10. Two blocks,
        // one independent move chain = exactly one consumed charge.
        r.move_to(i,20,"Dash");
        assert_eq!(r.players[i].position,10);
        assert_eq!(r.players[i].break_ladder,1);
        assert!(!r.bombs.contains_key(&20));
        let events:Vec<_>=r.recent_frames.iter().filter(|f|f.seq>before).collect();
        assert_eq!(events.iter().filter(|f| f.text.contains("memblokir tangga")).count(),2);
        assert_eq!(events.iter().filter(|f| f.text.starts_with("Break Ladders") && f.text.contains("tersisa")).count(),1);
        assert_eq!(events.last().unwrap().effect_state.as_ref().unwrap()["players"][i]["breakLadder"],1);
        // A normal roll without a ladder also consumes one.
        r.players[i].position=20; r.players[i].extra=1;
        r.roll_inner(i, Some(3)); discard_incidental_rewards(&mut r);
        assert_eq!(r.players[i].position,23);
        assert_eq!(r.players[i].break_ladder,0);
        assert_eq!(r.current,i);
        // Reapply before bonus; snake -> ladder -> mine -> second ladder
        // blocks all, but the dice-driven resolution spends only one.
        r.apply_item(i,"break-ladders",None);
        r.bombs.insert(20, Trap { owner_id:r.players[j].id.clone(), armed:true, owner_safe: false,remaining_hits:1,initial_hits:1 });
        r.players[i].position=29;
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        assert_eq!(r.players[i].position,10);
        assert_eq!(r.players[i].break_ladder,1);
        assert_eq!(r.current,j);
        // A skipped personal turn does not consume the charge.
        r.resolve_freeze(i,"self"); r.end_turn();
        assert_eq!(r.current,j); assert_eq!(r.players[i].break_ladder,1);
        r.end_turn(); assert_eq!(r.current,i);
        r.players[i].position=99;
        r.roll_inner(i,Some(6)); discard_incidental_rewards(&mut r);
        assert_eq!(r.players[i].position,99); assert_eq!(r.players[i].break_ladder,0);
        // Each independent movement source shares the same consumption rule.
        for source in ["Gravity","Teleport","Swap"] {
            r.apply_item(i,"break-ladders",None);
            r.players[i].position=19; r.move_to(i,20,source);
            assert_eq!(r.players[i].position,20);
            assert_eq!(r.players[i].break_ladder,1);
            r.apply_item(i,"cleanse",None);
            assert_eq!(r.players[i].break_ladder,0);
        }
    }
    #[test]
    fn protection_charges_spend_once_on_roll_or_independent_block() {
        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        let i = r.current; let j = (i + 1) % 2;
        let owner = r.players[j].id.clone();
        let arm = |r: &mut Room, p| {
            r.bombs.insert(p, Trap { owner_id: owner.clone(), armed: true, owner_safe: false, remaining_hits: 1, initial_hits: 1 });
            r.freeze_traps.insert(p, Trap { owner_id: owner.clone(), armed: true, owner_safe: false, remaining_hits: 1, initial_hits: 1 });
        };
        r.map.snakes.insert(40, 20);
        r.players[i].shield = 2;
        r.players[i].trap_shield = 2;
        r.players[i].position = 30;
        r.move_to(i, 32, "Dash");
        assert_eq!((r.players[i].shield, r.players[i].trap_shield), (2, 2));
        // A snake, bomb and freeze trap overlap on the independent landing.
        // The trap shield covers both traps but loses only one charge.
        arm(&mut r, 40);
        r.move_to(i, 40, "Teleport");
        assert_eq!(r.players[i].position, 40);
        assert_eq!(r.players[i].freeze, 0);
        assert!(!r.bombs.contains_key(&40) && !r.freeze_traps.contains_key(&40));
        assert_eq!((r.players[i].shield, r.players[i].trap_shield), (1, 1));
        // Normal roll (even with no target or an overshoot) spends one.
        r.players[i].position = 99;
        r.roll_inner(i, Some(3)); discard_incidental_rewards(&mut r);
        assert_eq!((r.players[i].shield, r.players[i].trap_shield), (0, 0));

        // Actual dice-driven blocks do not spend twice, and bonus rolls are
        // separate rolls even when in the same personal turn.
        r.end_turn(); assert_eq!(r.current, i);
        r.players[i].position = 39;
        r.players[i].shield = 2; r.players[i].trap_shield = 2;
        r.players[i].extra = 1;
        arm(&mut r, 40);
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        assert_eq!(r.current, i);
        assert_eq!(r.players[i].position, 40);
        assert_eq!((r.players[i].shield, r.players[i].trap_shield), (1, 1));
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        assert_eq!((r.players[i].shield, r.players[i].trap_shield), (0, 0));
        // Fresh rewards applied after the roll must never lose the charge
        // retroactively at end_turn or on another player's frozen turn.
        r.end_turn(); assert_eq!(r.current, i);
        r.acted = true;
        r.apply_item(i, "shield", None);
        r.apply_item(i, "shield-trap", None);
        let fresh = (r.players[i].shield, r.players[i].trap_shield);
        assert!(fresh.0 > 0 && fresh.1 > 0);
        r.players[i].freeze = 1;
        r.end_turn(); r.end_turn();
        assert_ne!(r.current, i);
        assert_eq!((r.players[i].shield, r.players[i].trap_shield), fresh);
    }
    #[test]
    fn swap_spends_only_protections_that_actually_block_individually() {
        let mut r = room(true, false); clear_timing_fixture(&mut r);
        let i = r.current; let j = (i + 1) % 2;
        r.map.snakes.insert(40, 20);
        r.bombs.insert(30, Trap { owner_id: r.players[i].id.clone(), armed: true, owner_safe: false, remaining_hits: 1, initial_hits: 1 });
        r.players[i].position = 30; r.players[j].position = 40;
        for player in &mut r.players {
            player.shield = 2; player.trap_shield = 2;
        }
        r.apply_item(i, "swap-place", None);
        assert_eq!((r.players[i].position, r.players[j].position), (40, 30));
        assert_eq!((r.players[i].shield, r.players[i].trap_shield), (1, 2));
        assert_eq!((r.players[j].shield, r.players[j].trap_shield), (2, 1));
    }
    #[test]
    fn protection_refresh_from_one_guarantees_two_charges() {
        let mut r=room(true,false);
        let i=r.current;
        r.players[i].shield=1;
        r.players[i].trap_shield=1;
        r.apply_item(i,"shield",None);
        r.apply_item(i,"shield-trap",None);
        assert_eq!(r.players[i].shield,2);
        assert_eq!(r.players[i].trap_shield,2);
    }
    #[test]
    fn capped_inventory_and_gift_retain_items_and_privacy() {
        let mut r = room(true, false); clear_timing_fixture(&mut r);
        let i = r.current; let j = (i + 1) % 2;
        let owner = r.players[i].id.clone(); let other = r.players[j].id.clone();
        r.players[i].reverse = 2;
        r.players[i].inventory = vec!["reverse-dice".into(), "shield".into()];
        let before = (r.version, r.action_count, r.players[i].used);
        let info = r.snapshot_for(&owner);
        assert!(info["inventoryUseProblems"][0].as_str().unwrap().contains("batas maksimum"));
        assert!(info["inventoryUseProblems"][1].is_null());
        assert!(r.snapshot_for(&other).get("inventoryUseProblems").is_none());
        assert!(r.use_inventory(i, 0).unwrap_err().contains("tetap tersimpan"));
        assert_eq!(before, (r.version, r.action_count, r.players[i].used));
        assert_eq!(r.players[i].inventory, vec!["reverse-dice", "shield"]);
        r.queue.push_back(Reward{player:i,item:"reverse-dice".into(),source:"Board".into(),number:1});
        r.phase = "resolving".into(); r.process_queue();
        let before = r.version;
        let err = r.decide(i, "use").unwrap_err();
        assert!(err.contains("tetap tersedia"));
        assert!(!err.contains("Reverse") && !err.contains("reverse"));
        assert_eq!(r.version, before);
        assert!(r.pending.is_some());
        assert!(r.snapshot_for(&owner)["pending"]["item"].is_null());
        assert!(r.snapshot_for(&other)["pending"]["item"].is_null());
        let kept = r.decide(i, "keep").unwrap();
        assert_eq!(kept.item, "sealed"); assert_eq!(r.players[i].inventory.len(), 3);
        // A repeated status can refresh from a partially spent charge.
        r.players[i].reverse = 1;
        r.use_inventory(i, 0).unwrap();
        assert_eq!(r.players[i].reverse, 2);

        // The automatic non-tactical reward route skips a saturated item once
        // rather than looping or consuming a use; tactical blind timeout uses
        // its original keep-or-discard decision instead.
        r.settings.tactical_inventory = false;
        let used = r.players[i].used;
        r.queue.push_back(Reward{player:i,item:"reverse-dice".into(),source:"Lucky".into(),number:2});
        r.phase = "resolving".into(); r.process_queue();
        assert!(r.queue.is_empty() && r.pending.is_none());
        assert_eq!(r.players[i].used, used);
    }
    #[test]
    fn stacking_caps_are_enforced_and_double_budget_is_per_personal_turn() {
        let mut r = room(true, false); clear_timing_fixture(&mut r);
        let i = r.current;
        r.players[i].inventory = vec!["double-dice".into(); 3];
        r.use_inventory(i,0).unwrap();r.use_inventory(i,0).unwrap();
        assert_eq!(r.players[i].extra, 2);
        assert!(r.use_inventory(i,0).is_err()); assert_eq!(r.players[i].inventory.len(),1);
        r.players[i].position = 40;
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        // After the first normal roll, only the next playable turn budget can
        // be filled. It never adds a fourth roll to this personal turn.
        r.use_inventory(i,0).unwrap();
        r.players[i].inventory = vec!["double-dice".into(); 2];
        r.use_inventory(i,0).unwrap();
        assert_eq!(r.players[i].extra_next,2); assert_eq!(r.players[i].extra,1);
        assert!(r.use_inventory(i,0).is_err());
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        r.roll_inner(i, Some(1)); discard_incidental_rewards(&mut r);
        assert_eq!(r.players[i].rolls,3); assert_ne!(r.current,i);
        r.end_turn(); assert_eq!(r.current,i); assert_eq!(r.players[i].extra,2);
        assert!(r.use_inventory(i,0).is_err());
        r.players[i].shield=2; r.players[i].trap_shield=2; r.players[i].reverse=2;
        r.players[i].break_ladder=2; r.players[i].charm=2; r.players[i].heavy=1;
        r.players[i].freeze=2; r.friendly_fire=16;
        r.players[i].anchor=true; r.players[i].anchor_birth=r.players[i].turns;
        let used = r.players[i].used;
        for item in ["shield","shield-trap","reverse-dice","break-ladders","lucky-charm",
            "heavy-dice","freeze","friendly-fire","anchor","double-dice"] {
            assert!(r.item_at_cap(i,item), "{item}");
            r.apply_item(i,item,Some("self"));
            assert_eq!(r.players[i].used,used);
        }
        // A third mandatory freeze never queues a third skip, including a
        // trap landing when not voluntarily using an item.
        r.players[i].trap_shield = 0;
        r.players[i].position = 44;
        r.freeze_traps.insert(45, Trap { owner_id: r.players[i].id.clone(), armed: true, owner_safe: false, remaining_hits: 1, initial_hits: 1 });
        r.move_to(i,45,"Dash");
        assert_eq!(r.players[i].freeze,2); assert!(!r.freeze_traps.contains_key(&45));
        r.resolve_freeze(i,"self"); assert_eq!(r.players[i].freeze,2);
    }
    #[test]
    fn friendly_fire_spends_each_roll_including_double_dice_not_skips() {
        let mut r = room(true,false);
        clear_timing_fixture(&mut r);
        r.map.snakes.clear();r.map.ladders.clear();r.boxes.clear();
        let i=r.current;let j=(i+1)%2;
        r.friendly_fire=5;r.players[i].position=32;r.players[j].position=34;
        r.players[i].extra=1;
        r.roll_inner(i,Some(2));discard_incidental_rewards(&mut r);
        assert_eq!(r.players[j].position,0);
        assert_eq!(r.friendly_fire,4);assert_eq!(r.current,i);
        assert!(r.recent_frames.iter().any(|f| f.text=="Friendly Fire: 4 roll tersisa"));
        r.roll_inner(i,Some(2));discard_incidental_rewards(&mut r);
        assert_eq!(r.friendly_fire,3);
        let current=r.current;
        r.move_to(current,45,"Gravity");assert_eq!(r.friendly_fire,3);
        r.end_turn();assert_eq!(r.friendly_fire,3);
        // A post-roll activation has all its new global rolls available.
        r.friendly_fire=0;r.apply_item(r.current,"friendly-fire",None);
        let acquired=r.friendly_fire;assert!((5..=16).contains(&acquired));
        r.end_turn();assert_eq!(r.friendly_fire,acquired);
    }
    #[test]
    fn friendly_fire_counter_spends_at_first_landing_before_chain() {
        for initial in [1, 5] {
            let mut r = room(true, false);
            clear_timing_fixture(&mut r);
            let i = r.current; let j = (i + 1) % 2;
            r.players[i].position = 20; r.players[j].position = 22;
            r.map.snakes.insert(22, 12); r.map.ladders.insert(12, 30);
            r.friendly_fire = initial;
            let before = r.version;
            r.roll_inner(i, Some(2));
            let frames: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > before).collect();
            let dice = frames.iter().find(|f| f.text.ends_with("roll 2")).unwrap();
            assert_eq!(dice.effect_state.as_ref().unwrap()["friendlyFire"], initial);
            let landing = frames.iter().find(|f| f.movement.as_ref().is_some_and(|m| m.source == "dice")).unwrap();
            assert_eq!(landing.effect_state.as_ref().unwrap()["friendlyFire"], initial - 1);
            assert!(frames.iter().filter(|f| f.seq >= landing.seq).all(|f| f.effect_state.as_ref().unwrap()["friendlyFire"] == initial - 1));
            assert_eq!(r.players[j].position, 0, "last charge still hits");
            assert_eq!(r.players[i].position, 30);
        }
        // An overshoot/Reverse standstill is still a valid roll. A trap may
        // subsequently displace the avatar, but it cannot spend a second charge.
        let mut r = room(true, false); clear_timing_fixture(&mut r);
        let i = r.current; r.players[i].position = 99; r.friendly_fire = 3;
        r.apply_item(i, "land-mine", None);
        let before = r.version;
        r.roll_inner(i, Some(2));
        let frames: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > before).collect();
        let stop = frames.iter().find(|f| f.text.starts_with("Overshoot:")).unwrap();
        assert_eq!(stop.effect_state.as_ref().unwrap()["friendlyFire"], 2);
        assert!(frames.iter().any(|f| f.seq > stop.seq && f.movement.as_ref().is_some_and(|m| m.source == "Land Mine")));
        assert_eq!(r.friendly_fire, 2);
    }
    #[test]
    fn friendly_fire_collision_cue_matches_contact_and_victim_movement() {
        for tempo in [Tempo::Fast, Tempo::Normal, Tempo::Relaxed] {
            let mut r = room(true,false); clear_timing_fixture(&mut r); r.settings.tempo = tempo;
            let i = r.current; let j = (i + 1) % 2;
            r.friendly_fire = 5; r.players[i].position = 32; r.players[j].position = 34;
            r.move_to(i,34,"dice");
            let timed: Vec<_> = r.recent_frames.iter().filter(|f|f.motion.is_some()).collect();
            let [walk,cue,victim] = timed.as_slice() else {panic!("unexpected motion")};
            let w=walk.motion.unwrap(); let c=cue.motion.unwrap(); let v=victim.motion.unwrap();
            assert_eq!(w.settle_ms,DICE_PORTAL_CONTACT_MS);
            assert_eq!(c.start_at_ms,w.start_at_ms+w.duration_ms+DICE_PORTAL_CONTACT_MS);
            assert_eq!(c.duration_ms,0); assert_eq!(v.start_at_ms,c.start_at_ms);
            let marker=cue.effect_cue.as_ref().unwrap();
            assert_eq!(marker.player_id,r.players[j].id);assert_eq!(marker.item,"friendly-fire");
            assert_eq!(marker.origin,"collision");assert_eq!(marker.position,34);
            assert_eq!(victim.movement.as_ref().unwrap().player_id,r.players[j].id);
            assert_eq!(r.players[j].position,0);assert_eq!(r.players[i].position,34);
        }
    }
    #[test]
    fn swap_consumes_only_players_who_actually_block_a_ladder() {
        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        let i=r.current; let j=(i+1)%2;
        r.map.ladders.insert(20,50);
        r.players[i].position=20; r.players[j].position=40;
        r.apply_item(i,"break-ladders",None);
        r.apply_item(j,"break-ladders",None);
        r.apply_item(i,"swap-place",None);
        assert_eq!(r.players[i].position,40); assert_eq!(r.players[j].position,20);
        assert_eq!(r.players[i].break_ladder,2); // landed on normal tile
        assert_eq!(r.players[j].break_ladder,1); // target also resolves own effect
        r.apply_item(i,"swap-place",None);
        assert_eq!(r.players[i].position,20); assert_eq!(r.players[j].position,40);
        assert_eq!(r.players[i].break_ladder,1); assert_eq!(r.players[j].break_ladder,1);
    }
    #[test]
    fn roll_effects_notify_first_applicable_roll_not_every_roll() {
        let mut r = room(true, false);
        let i = r.current;
        let id = r.players[i].id.clone();
        r.map.ladders.clear();
        r.map.snakes.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        let before = r.version;
        r.apply_item(i, "reverse-dice", None);
        r.apply_item(i, "heavy-dice", None);
        assert_eq!(r.players[i].reverse, 2);
        assert_eq!(r.players[i].heavy, 1);
        assert!(r.recent_frames.iter().filter(|f| f.seq > before).all(|f| f.motion.is_none() && f.effect_cue.is_none()));
        // Forced dice results verify presentation without relying on RNG.
        // Discard any incidental lucky reward rather than applying its effect.
        r.settings.tactical_inventory = true;
        let finish_roll = |r: &mut Room| {
            while r.pending.is_some() {
                let recipient = r.idx(&r.pending.as_ref().unwrap().player_id).unwrap();
                r.decide(recipient, "discard").unwrap();
            }
        };
        r.players[i].position = 40;
        r.players[i].extra = 3;
        r.roll_inner(i, Some(3));
        finish_roll(&mut r);
        assert_eq!(r.players[i].position, 37);
        assert_eq!(r.players[i].reverse, 1);
        assert_eq!(r.players[i].heavy, 0);
        assert!(!r.players[i].reverse_notice_pending && !r.players[i].heavy_notice_pending);
        // Refresh an ongoing reverse effect: no second activation popup.
        r.apply_item(i, "reverse-dice", None);
        r.roll_inner(i, Some(3));
        finish_roll(&mut r);
        assert_eq!(r.players[i].position, 34);
        r.roll_inner(i, Some(3));
        finish_roll(&mut r);
        assert_eq!(r.players[i].position, 31);
        assert_eq!(r.players[i].reverse, 0);
        let activations: Vec<_> = r.recent_frames.iter().filter(|f| f.seq > before &&
            (f.text.starts_with("Heavy Dice aktif") || f.text.starts_with("Reverse Dice aktif"))).collect();
        assert_eq!(activations.len(), 2);
        assert!(activations.iter().all(|f| f.motion.unwrap().duration_ms == EFFECT_NOTICE_MS
            && f.effect_cue.as_ref().unwrap().player_id == id));
        assert_eq!(activations[0].effect_cue.as_ref().unwrap().item, "heavy-dice");
        assert_eq!(activations[1].effect_cue.as_ref().unwrap().item, "reverse-dice");

        // A new effect after expiry is a distinct activation, while a pending
        // one cleared before applying emits no start cue.
        r.apply_item(i, "reverse-dice", None);
        r.apply_item(i, "heavy-dice", None);
        r.apply_item(i, "cleanse", None);
        assert!(!r.players[i].reverse_notice_pending && !r.players[i].heavy_notice_pending);
        r.apply_item(i, "reverse-dice", None);
        assert!(r.players[i].reverse_notice_pending);
        let second = r.version;
        r.roll_inner(i, Some(1));
        finish_roll(&mut r);
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > second && f.text.starts_with("Reverse Dice aktif")).count(), 1);
        assert_eq!(r.recent_frames.iter().filter(|f| f.seq > second && f.text.starts_with("Heavy Dice aktif")).count(), 0);
    }
    #[test]
    fn board_item_timeline_records_arming_at_owner_departure() {
        let mut r = room(true, false);
        let i = r.current;
        r.players[i].position = 40;
        r.map.snakes.remove(&40);
        r.bombs.remove(&40);
        r.apply_item(i, "land-mine", None);
        let before = r.recent_frames.back().unwrap().board_items.as_ref().unwrap();
        assert!(!before.bombs[&40].armed);
        r.step(i, 43, "dice");
        let frame = r.recent_frames.back().unwrap();
        assert_eq!(frame.movement.as_ref().unwrap().from, 40);
        assert!(frame.board_items.as_ref().unwrap().bombs[&40].armed);
        assert!(r.replay.last().unwrap().board_items.is_none());
    }
    #[test]
    fn public_effect_cues_identify_victim_and_protection() {
        let mut r = room(true, false);
        let i = r.current;
        let j = (i + 1) % 2;
        r.map.snakes.clear();
        r.map.ladders.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        r.players[j].position = 12;
        r.freeze_traps.insert(13, Trap {
            owner_id: r.players[i].id.clone(), armed: true, owner_safe: false, remaining_hits: 1, initial_hits: 1,
        });
        r.move_to(j, 13, "dice");
        let trap = r.recent_frames.back().unwrap();
        let cue = trap.effect_cue.as_ref().unwrap();
        assert_eq!(cue.player_id, r.players[j].id);
        assert_eq!(cue.origin, "trap");
        let public = trap.effect_state.as_ref().unwrap();
        assert_eq!(public["players"][j]["freeze"], 1);
        assert!(public["players"][j].get("inventory").is_none());
        assert!(public["players"][j].get("token").is_none());
        let movement = r.recent_frames.iter().rev().find(|f| f.movement.is_some()).unwrap().motion.unwrap();
        assert!(trap.motion.unwrap().start_at_ms >= movement.start_at_ms + movement.duration_ms + 170);
        r.map.snakes.insert(14, 10);
        r.players[j].shield = 1;
        r.move_to(j, 14, "dice");
        let blocked = r.recent_frames.back().unwrap();
        assert_eq!(blocked.effect_cue.as_ref().unwrap().origin, "blocked");
        assert_eq!(blocked.effect_cue.as_ref().unwrap().player_id, r.players[j].id);
        assert_eq!(r.players[j].position, 14);
        r.apply_item(j, "freeze", Some("self"));
        let use_frame = r.recent_frames.iter().rev().find(|f| f.text.ends_with("menggunakan freeze")).unwrap();
        assert_eq!(use_frame.effect_cue.as_ref().unwrap().origin, "self");
        assert_eq!(use_frame.effect_state.as_ref().unwrap()["players"][j]["freeze"], 2);
    }
    #[test]
    fn old_powerups_and_counters() {
        let mut r = room(true, false);
        r.map.ladders.clear();
        r.map.snakes.clear();
        r.boxes.clear();
        let i = r.current;
        let j = (i + 1) % 2;
        r.players[i].position = 50;
        r.apply_item(i, "gravity", None);
        assert!((15..=85).contains(&r.players[i].position) && r.players[i].position != 50);
        r.players[i].position = 90;
        r.apply_item(i, "teleport", None);
        assert!((40..90).contains(&r.players[i].position));
        r.players[i].position = 30;
        r.apply_item(i, "reverse-dice", None);
        assert_eq!(r.players[i].reverse, 2);
        r.apply_item(i, "break-ladders", None);
        assert_eq!(r.players[i].break_ladder, 2);
        r.apply_item(i, "shield", None);
        assert!((1..=2).contains(&r.players[i].shield));
        r.apply_item(i, "shield-trap", None);
        assert!((1..=2).contains(&r.players[i].trap_shield));
        r.acted = true;
        r.apply_item(i, "double-dice", None);
        assert_eq!(r.players[i].extra_next, 1);
        assert_eq!(r.players[i].extra, 0);
        r.apply_item(i, "friendly-fire", None);
        assert!((5..=16).contains(&r.friendly_fire));
        r.players[j].position = 35;
        r.players[j].shield = 2;
        r.players[j].trap_shield = 2;
        r.move_to(i, 35, "dice");
        assert_eq!(r.players[j].position, 0);
        r.players[i].position = 45;
        r.resolve_freeze(i, "trap");
        assert!(!r.freeze_traps[&45].armed);
        r.move_to(i, 46, "Dash");
        assert!(r.freeze_traps[&45].armed);
        r.players[j].trap_shield = 0;
        r.move_to(j, 45, "Dash");
        assert_eq!(r.players[j].freeze, 1);
    }
    #[test]
    fn blind_reward_animation_payload_identical_for_distinct_items() {
        let mut r=room(true,false); r.settings.tactical_inventory=true;
        let i=r.current; let owner=r.players[i].id.clone(); let other=r.players[(i+1)%2].id.clone();
        r.queue.push_back(Reward{player:i,item:"shield".into(),source:"Board".into(),number:1});
        r.phase="resolving".into();r.resume_roll=false;r.process_queue();
        let shield_owner=r.snapshot_for(&owner);let shield_other=r.snapshot_for(&other);
        r.pending.as_mut().unwrap().item="gravity".into();
        let gravity_owner=r.snapshot_for(&owner);let gravity_other=r.snapshot_for(&other);
        for (a,b) in [(shield_owner,gravity_owner),(shield_other,gravity_other)] {
            assert_eq!(a["pending"],b["pending"]);
            assert_eq!(a["recentFrames"],b["recentFrames"]);
            assert_eq!(a["log"],b["log"]);
            assert!(a["pending"]["item"].is_null());
        }
    }
    #[test]
    fn blind_reward_and_clear_all_inventory() {
        let mut r = room(true, false);
        r.settings.tactical_inventory = true;
        let i = r.current;
        let j = (i + 1) % 2;
        let owner = r.players[i].id.clone();
        let other = r.players[j].id.clone();
        r.queue.push_back(Reward {
            player: i,
            item: "shield".into(),
            source: "Board".into(),
            number: 1,
        });
        r.phase = "resolving".into();
        r.resume_roll = false;
        r.process_queue();
        assert_eq!(r.phase, "decision");
        assert!(r.snapshot_for(&owner)["pending"]["item"].is_null());
        assert!(r.snapshot_for(&other)["pending"]["item"].is_null());
        assert_eq!(r.pending.as_ref().unwrap().item, "shield");
        r.decide(i, "keep").unwrap();
        assert_eq!(r.players[i].inventory, vec!["shield"]);
        assert_eq!(
            r.snapshot_for(&owner)["players"][i]["inventory"][0],
            "shield"
        );
        assert!(r.snapshot_for(&other)["players"][i]["inventory"]
            .as_array()
            .unwrap()
            .is_empty());
        r.players[i].inventory.push("dash".into());
        r.players[i].inventory.push("anchor".into());
        assert_eq!(r.players[i].inventory, vec!["shield", "dash", "anchor"]);
        assert!(r.clear_inventory(j).is_err());
        r.clear_inventory(i).unwrap();
        assert!(r.players[i].inventory.is_empty());
        // Discard blind: no item text leaked into the history; no item stored.
        r.queue.push_back(Reward {
            player: i,
            item: "teleport".into(),
            source: "Board".into(),
            number: 1,
        });
        r.phase = "resolving".into();
        r.resume_roll = false;
        r.process_queue();
        assert!(r.snapshot_for(&owner)["pending"]["item"].is_null());
        r.decide(i, "discard").unwrap();
        assert!(r.players[i].inventory.is_empty());
        assert!(!r.log.iter().any(|x| x.contains("teleport")));
        // Use Now reveals activation only after decision.
        r.queue.push_back(Reward {
            player: i,
            item: "shield".into(),
            source: "Board".into(),
            number: 1,
        });
        r.phase = "resolving".into();
        r.resume_roll = false;
        r.process_queue();
        r.decide(i, "use").unwrap();
        assert!(r.players[i].shield > 0);
        assert!(r.log.iter().any(|x| x.ends_with(" menggunakan shield")));
    }
    #[test]
    fn movement_direction_is_position_biased_and_legal() {
        for (position, expected) in [(0, 90), (10, 90), (20, 80), (30, 70), (40, 60),
            (41, 50), (50, 50), (59, 50), (60, 40), (70, 30), (80, 20), (90, 10), (99, 10)] {
            // Exhaust all possible random rolls: no statistically flaky assertion.
            let up_count = (0..100)
                .filter(|&draw| biased_direction(position, true, true, draw) == Some(true))
                .count();
            assert_eq!(up_count, expected);
            for draw in 0..100 {
                assert_eq!(biased_direction(position, true, false, draw), Some(true));
                assert_eq!(biased_direction(position, false, true, draw), Some(false));
                assert_eq!(biased_direction(position, false, false, draw), None);
            }
        }
        let mut r = room(true, false);
        let i = r.current;
        r.map.ladders.clear();
        r.map.snakes.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        r.players[i].locked = false;
        for _ in 0..20 {
            r.players[i].position = 0;
            r.apply_item(i, "gravity", None);
            assert!((1..=35).contains(&r.players[i].position));
            r.players[i].position = 94;
            r.apply_item(i, "gravity", None);
            assert!((59..=93).contains(&r.players[i].position));
            r.players[i].position = 90;
            r.apply_item(i, "teleport", None);
            assert!((40..=89).contains(&r.players[i].position));
        }
    }
    #[test]
    fn gravity_bidirectional_bounds_and_lock() {
        let mut r = room(true, false);
        let i = r.current;
        r.map.ladders.clear();
        r.map.snakes.clear();
        r.boxes.clear();
        r.bombs.clear();
        r.freeze_traps.clear();
        let mut saw_up = false;
        let mut saw_down = false;
        for _ in 0..120 {
            r.players[i].position = 50;
            r.apply_item(i, "gravity", None);
            let p = r.players[i].position;
            assert!((15..=85).contains(&p) && p != 50);
            saw_up |= p > 50;
            saw_down |= p < 50;
        }
        assert!(saw_up && saw_down);
        for _ in 0..30 {
            r.players[i].position = 93;
            r.apply_item(i, "gravity", None);
            assert!((58..=94).contains(&r.players[i].position));
        }
        r.players[i].position = 0;
        r.players[i].locked = true;
        for _ in 0..30 {
            r.apply_item(i, "gravity", None);
            assert_eq!(r.players[i].position, 0);
        }
    }
    #[test]
    fn invalid_land_mine_keeps_inventory_and_blind_reward() {
        let mut r=room(true,false);r.settings.tactical_inventory=true;r.map.snakes.clear();r.map.ladders.clear();r.boxes.clear();r.bombs.clear();
        let i=r.current;let j=(i+1)%r.players.len();let owner=r.players[i].id.clone();let other=r.players[j].id.clone();
        r.map.snakes.insert(54,34);r.players[i].shield=2;r.players[i].position=53;r.move_to(i,54,"dice");assert_eq!(r.players[i].position,54);
        r.players[i].inventory.push("land-mine".into());let before=r.version;let used=r.players[i].used;let actions=r.action_count;
        let err=r.use_inventory(i,0).unwrap_err();assert!(err.contains("Petak tidak valid"));assert_eq!(r.players[i].inventory,vec!["land-mine"]);assert_eq!(r.players[i].used,used);assert_eq!(r.action_count,actions);assert_eq!(r.version,before);assert!(r.bombs.is_empty());
        r.queue.push_back(Reward{player:i,item:"land-mine".into(),source:"Board".into(),number:1});r.phase="resolving".into();r.resume_roll=false;r.process_queue();
        let receipt=r.decide(i,"use").unwrap();assert_eq!(receipt.outcome,"kept");assert!(receipt.detail.contains("Petak tidak valid"));assert_eq!(r.players[i].inventory.len(),2);assert_eq!(r.players[i].used,used);assert!(r.bombs.is_empty());
        r.players[i].inventory.push("shield".into());r.queue.push_back(Reward{player:i,item:"land-mine".into(),source:"Lucky".into(),number:2});r.phase="resolving".into();r.process_queue();
        let receipt=r.decide(i,"use").unwrap();assert_eq!(receipt.outcome,"kept");assert_eq!(r.players[i].inventory.len(),3);assert_eq!(r.players[i].deferred_mines,1);assert_eq!(r.snapshot_for(&owner)["deferredMineCount"],1);assert_eq!(r.snapshot_for(&other)["deferredMineCount"],0);
        r.prepare_turn();assert_eq!(r.players[i].deferred_mines,1);assert!(r.bombs.is_empty());
        r.players[i].position=55;r.prepare_turn();assert_eq!(r.players[i].deferred_mines,0);assert_eq!(r.players[i].used,used+1);assert!(!r.bombs[&55].armed);
        r.settings.tactical_inventory=false;r.players[i].position=54;r.apply_item(i,"land-mine",None);assert_eq!(r.players[i].deferred_mines,1);assert_eq!(r.players[i].used,used+1);
        r.players[i].position=56;r.prepare_turn();assert_eq!(r.players[i].deferred_mines,0);assert!(!r.bombs[&56].armed);
    }
    #[test]
    fn ladder_foot_traps_wait_for_blocked_ladder_and_destination_traps_resolve() {
        let mut r=room(true,false);r.map.snakes.clear();r.map.ladders.clear();r.boxes.clear();r.bombs.clear();r.freeze_traps.clear();
        let i=r.current;let j=(i+1)%r.players.len();r.map.ladders.insert(20,50);r.map.snakes.insert(90,60);
        r.players[i].position=20;r.apply_item(i,"land-mine",None);r.resolve_freeze(i,"trap");assert!(r.log.iter().any(|s|s.contains("kaki tangga: hanya kena jika gagal naik")));r.move_to(i,21,"dice");assert!(r.bombs[&20].armed&&r.freeze_traps[&20].armed);
        r.players[j].position=19;r.move_to(j,20,"dice");assert_eq!(r.players[j].position,50);assert!(r.bombs.contains_key(&20)&&r.freeze_traps.contains_key(&20));
        r.players[j].position=19;r.players[j].break_ladder=1;r.move_to(j,20,"dice");assert_eq!(r.players[j].position,10);assert!(!r.bombs.contains_key(&20));assert!(r.freeze_traps.contains_key(&20));
        r.players[j].position=19;r.move_to(j,20,"dice");assert_eq!(r.players[j].position,20);assert_eq!(r.players[j].freeze,1);assert!(!r.freeze_traps.contains_key(&20));
        r.players[i].position=50;r.apply_item(i,"land-mine",None);r.move_to(i,51,"dice");r.players[j].break_ladder=0;r.players[j].position=19;r.move_to(j,20,"dice");assert_eq!(r.players[j].position,40);
        r.players[i].position=60;r.apply_item(i,"land-mine",None);r.move_to(i,61,"dice");r.players[j].position=89;r.move_to(j,90,"dice");assert_eq!(r.players[j].position,50);
    }
    #[test]
    fn private_inventory() {
        let mut r = room(true, false);
        let i = r.current;
        let j = (i + 1) % 2;
        r.players[j].inventory.push("teleport".into());
        let v = r.snapshot_for(&r.players[i].id);
        assert_eq!(v["players"][j]["inventory"].as_array().unwrap().len(), 0);
        assert_eq!(v["players"][j]["inventoryCount"], 1);
        assert!(v["players"][i].get("token").is_none());
    }
    #[test]
    fn powerup_simulations() {
        for players in 2..=6usize {
            for rep in 0..10usize {
                let mut r = Room::new(
                    "TEST".into(),
                    Settings {
                        mode: "powerups".into(),
                        max_players: players as u8,
                        hardcore: rep % 2 == 0,
                        tactical_inventory: false,
                        bomb_landing: true,
                        bomb_landing_limit: 5,
                        bots: 0,
                        tempo: Tempo::Relaxed,
                        turn_order: TurnOrder::Random,
                    },
                    maps()[rep % 4].clone(),
                    Player::new(profile(0), false),
                );
                for i in 1..players {
                    let mut p = Player::new(profile(i), false);
                    p.ready = true;
                    r.join(p).unwrap()
                }
                r.start(0).unwrap();
                for _ in 0..30000 {
                    if r.phase == "game_over" {
                        break;
                    }
                    r.roll(r.current).unwrap();
                    assert!(r
                        .players
                        .iter()
                        .all(|p| p.position <= 100 && (!p.winner || p.position == 100)));
                }
                assert_eq!(
                    r.rankings.len(),
                    players,
                    "rep {rep} players {players}, phase {}",
                    r.phase
                );
            }
        }
    }
    #[test]
    fn mine_detonates_on_contact_and_bounces_before_ladder_hold() {
        let mut r=room(true,false);let i=r.current;let j=(i+1)%r.players.len();
        r.map.snakes.clear();r.map.ladders.clear();r.boxes.clear();r.bombs.clear();
        r.map.ladders.insert(38,57);r.players[i].position=46;
        r.bombs.insert(48,Trap{owner_id:r.players[j].id.clone(),armed:true, owner_safe: false,remaining_hits:1,initial_hits:1});
        r.move_to(i,48,"dice");
        let timed:Vec<_>=r.recent_frames.iter().filter(|f|f.motion.is_some()).collect();
        let [walk,cue,bounce,ladder]=timed.as_slice() else {panic!("unexpected chain {timed:?}")};
        let w=walk.motion.unwrap();let c=cue.motion.unwrap();let b=bounce.motion.unwrap();let l=ladder.motion.unwrap();
        assert_eq!(w.settle_ms,MINE_CONTACT_MS);assert_eq!(c.start_at_ms,w.start_at_ms+w.duration_ms+MINE_CONTACT_MS);
        assert_eq!(c.duration_ms,MINE_CUE_MS);assert_eq!(b.start_at_ms,c.start_at_ms);
        assert_eq!(b.settle_ms,CHAIN_LANDING_PAUSE_MS);assert_eq!(l.start_at_ms,b.start_at_ms+b.duration_ms+CHAIN_LANDING_PAUSE_MS);
        assert_eq!(r.players[i].position,57);assert!(!r.bombs.contains_key(&48));
    }
    #[test]
    fn chained_landings_pause_before_next_motion_or_effect() {
        // Use real landing rules, not a browser-only wait. This exercises a
        // Gravity arrival at the foot of a ladder and a second landing effect.
        for tempo in [Tempo::Fast, Tempo::Normal, Tempo::Relaxed] {
            let mut r=room(true,false); r.settings.tempo=tempo;
            let i=r.current; r.players[i].position=45;
            r.map.ladders.clear(); r.map.snakes.clear(); r.boxes.clear();
            r.map.ladders.insert(23,38); r.map.snakes.insert(38,12);
            r.move_to(i,23,"Gravity");
            let moves:Vec<_>=r.recent_frames.iter().filter(|f| f.movement.is_some()).collect();
            assert_eq!(moves.len(),3);
            assert_eq!(moves[0].movement.as_ref().unwrap().source,"Gravity");
            assert_eq!(moves[1].movement.as_ref().unwrap().source,"Tangga");
            assert_eq!(moves[2].movement.as_ref().unwrap().source,"Ular");
            for pair in moves.windows(2) {
                let a=pair[0].motion.unwrap();let b=pair[1].motion.unwrap();
                assert_eq!(a.settle_ms,CHAIN_LANDING_PAUSE_MS);
                assert_eq!(b.start_at_ms-a.start_at_ms-a.duration_ms,CHAIN_LANDING_PAUSE_MS);
                assert_eq!(r.replay.iter().find(|f|f.seq==pair[0].seq).unwrap().motion.unwrap().settle_ms,CHAIN_LANDING_PAUSE_MS);
            }
            assert_eq!(moves[2].motion.unwrap().settle_ms,MOVEMENT_SETTLE_MS);
            // Landing on protected portal: the effect itself waits for the beat.
            r.players[i].position=45;r.players[i].shield=1;r.map.snakes.insert(40,20);
            r.move_to(i,40,"Teleport");
            let last=r.recent_frames.iter().rev().find(|f|f.text.contains("memblokir")).unwrap();let notice=last.motion.unwrap();
            assert_eq!(r.players[i].shield, 0);
            assert_eq!(r.recent_frames.back().unwrap().effect_state.as_ref().unwrap()["players"][i]["shield"], 0);
            let teleport=r.recent_frames.iter().rev().find(|f|f.movement.as_ref().is_some_and(|m|m.source=="Teleport")).unwrap().motion.unwrap();
            assert_eq!(teleport.settle_ms,CHAIN_LANDING_PAUSE_MS);
            assert_eq!(notice.start_at_ms-teleport.start_at_ms-teleport.duration_ms,CHAIN_LANDING_PAUSE_MS);
            assert_eq!(notice.duration_ms,EFFECT_NOTICE_MS);
        }
    }
    #[test]
    fn direct_dice_portal_has_short_contact_not_chain_pause() {
        for tempo in [Tempo::Fast, Tempo::Normal, Tempo::Relaxed] {
            for (from,landing,to,portal) in [(52,54,34,"Ular"),(36,38,57,"Tangga")] {
                let mut r=room(false,false); r.settings.tempo=tempo; let i=r.current;
                r.players[i].position=from; r.map.snakes.clear();r.map.ladders.clear();
                if portal=="Ular"{r.map.snakes.insert(landing,to);}else{r.map.ladders.insert(landing,to);}
                r.move_to(i,landing,"dice");
                let moves:Vec<_>=r.recent_frames.iter().filter(|f|f.movement.is_some()).collect();
                let a=moves[moves.len()-2].motion.unwrap();let b=moves[moves.len()-1].motion.unwrap();
                assert_eq!(a.settle_ms,DICE_PORTAL_CONTACT_MS);
                assert_eq!(b.start_at_ms,a.start_at_ms+a.duration_ms+DICE_PORTAL_CONTACT_MS);
                assert_eq!(moves.last().unwrap().movement.as_ref().unwrap().source,portal);
                assert_eq!(r.replay.iter().find(|f|f.seq==moves[moves.len()-2].seq).unwrap().motion.unwrap().settle_ms,DICE_PORTAL_CONTACT_MS);
            }
            let mut r=room(false,false);r.settings.tempo=tempo;let i=r.current;
            r.players[i].position=52;r.players[i].shield=1;r.map.snakes.clear();r.map.ladders.clear();r.map.snakes.insert(54,34);
            r.move_to(i,54,"dice");
            let last=r.recent_frames.back().unwrap();let notice=last.motion.unwrap();
            let roll=r.recent_frames.iter().rev().find(|f|f.movement.as_ref().is_some_and(|m|m.source=="dice")).unwrap().motion.unwrap();
            assert_eq!(roll.settle_ms,DICE_PORTAL_CONTACT_MS);
            assert_eq!(notice.start_at_ms,roll.start_at_ms+roll.duration_ms+DICE_PORTAL_CONTACT_MS);
        }
    }
    #[test]
    fn podium_queue_respects_first_landing_and_full_cadence() {
        for tempo in [Tempo::Fast, Tempo::Normal, Tempo::Relaxed] {
            let mut r = room(false, false);
            for k in 2..6 {
                r.players.push(Player::new(profile(k), true));
            }
            r.settings.tempo = tempo;
            let i = r.current;
            r.step(i, 1, "dice");
            let first = r.recent_frames.back().unwrap().motion.unwrap();
            // All five waiting players have room for a complete serial hop.
            assert!(first.settle_ms >= RAIL_LEAD_MS + (RAIL_HOP_MS + RAIL_GAP_MS)*5);
            r.step(i, 2, "dice");
            let next = r.recent_frames.back().unwrap().motion.unwrap();
            assert!(next.start_at_ms >= first.start_at_ms + first.duration_ms + first.settle_ms);
            r.step(i, 0, "Land Mine");
            let back = r.recent_frames.back().unwrap().motion.unwrap();
            assert!(back.duration_ms >= RAIL_LEAD_MS + (RAIL_HOP_MS + RAIL_GAP_MS)*5);
        }
    }
    #[test]
    fn motion_frames_are_ordered_and_bounded() {
        let mut r = room(false, false);
        let i = r.current;
        let pid = r.players[i].id.clone();
        r.step(i, 12, "dice");
        r.step(i, 24, "Tangga");
        let frames = r
            .recent_frames
            .iter()
            .filter_map(|f| f.movement.as_ref())
            .collect::<Vec<_>>();
        assert_eq!(frames[0].player_id, pid);
        assert_eq!(
            (frames[0].from, frames[0].to, frames[0].source.as_str()),
            (0, 12, "dice")
        );
        assert_eq!(
            (frames[1].from, frames[1].to, frames[1].source.as_str()),
            (12, 24, "Tangga")
        );
        for n in 0..80 {
            r.note(format!("observer event {n}"));
        }
        assert_eq!(r.recent_frames.len(), 48);
        assert_eq!(r.recent_frames.back().unwrap().seq, r.version);
        assert!(r
            .recent_frames
            .iter()
            .zip(r.recent_frames.iter().skip(1))
            .all(|(a, b)| a.seq < b.seq));
        assert!(!r.snapshot_for(&pid)["recentFrames"]
            .as_array()
            .unwrap()
            .is_empty());
    }

    #[test]
    fn random_traps_obey_mode_and_tempo() {
        let arena = crate::arena::random_arena(&crate::arena::ArenaRequest::default()).unwrap();
        for power in [false, true] {
            let mut r = room(power, false);
            r.map = arena.clone();
            r.bombs.clear();
            r.freeze_traps.clear();
            r.seed_arena_traps();
            if power {
                assert_eq!(
                    r.bombs.keys().copied().collect::<HashSet<_>>(),
                    arena.starting_mines.iter().copied().collect()
                );
                assert_eq!(
                    r.freeze_traps.keys().copied().collect::<HashSet<_>>(),
                    arena.starting_freeze_traps.iter().copied().collect()
                );
                assert!(r.bombs.values().all(|x| x.armed && x.remaining_hits == 1));
            } else {
                assert!(r.bombs.is_empty() && r.freeze_traps.is_empty());
            }
        }
        assert_eq!(Tempo::Relaxed.turn_seconds(true), 2);
        assert_eq!(Tempo::Normal.turn_seconds(true), 1);
        assert_eq!(Tempo::Fast.turn_seconds(true), 1);
        assert_eq!(Tempo::Relaxed.turn_seconds(false), 30);
        assert!(Tempo::Relaxed.decision_seconds() > Tempo::Fast.decision_seconds());
    }
    #[test]
    fn classic_simulation() {
        for mut r in (0..20).map(|_| room(false, false)) {
            for _ in 0..30000 {
                if r.phase == "game_over" {
                    break;
                }
                r.roll(r.current).unwrap();
            }
            assert_eq!(r.rankings.len(), 2);
        }
    }
    #[test]
    fn recovery_continue_carries_identity_inventory_and_wins() {
        let mut r = room(true, false);
        let host = r.host_id.clone();
        let a = r.players[0].id.clone();
        let b = r.players[1].id.clone();
        r.players[0].inventory.push("shield".into());
        r.players[1].inventory.push("dash".into());
        let match_before = r.match_id.clone();
        let winner = r.current;
        r.win(winner);
        assert!(r.finish_if_last());
        assert_eq!(r.phase, "game_over");
        assert_eq!(r.rankings.len(), 2);
        assert_eq!(r.players[winner].wins, 1);
        r.continue_match(r.idx(&a).unwrap()).unwrap();
        assert_eq!(r.phase, "game_over");
        r.continue_match(r.idx(&b).unwrap()).unwrap();
        assert_eq!(r.phase, "lobby");
        assert!(r.continued_session);
        assert_eq!(r.match_id, match_before);
        assert!(r.players.iter().all(|p| p.ready && p.inventory.len() == 1));
        r.start(r.idx(&host).unwrap()).unwrap();
        assert_ne!(r.match_id, match_before);
        assert_eq!(r.players.iter().map(|p| p.wins).sum::<u32>(), 1);
        assert!(r.players.iter().all(|p| p.inventory.len() == 1));
    }
    #[test]
    fn recovery_creator_gate_and_unique_colors() {
        let mut r = Room::new(
            "AABBCC".into(),
            Settings {
                mode: "classic".into(),
                max_players: 4,
                hardcore: false,
                tactical_inventory: false,
                bomb_landing: false,
                bomb_landing_limit: 20,
                bots: 0,
                tempo: Tempo::Fast,
                turn_order: TurnOrder::Random,
            },
            maps()[0].clone(),
            Player::new(profile(0), false),
        );
        let mut another = profile(1);
        another.color = r.players[0].profile.color.clone();
        r.join(Player::new(another, false)).unwrap();
        r.join(Player::new(profile(2), false)).unwrap();
        assert_ne!(r.players[0].profile.color, r.players[1].profile.color);
        r.continued_session = true;
        r.previous_participants = r.players.iter().map(|p| p.id.clone()).collect();
        assert_eq!(r.admission_status(), "lobby");
        r.leave(r.idx(&r.original_host_id).unwrap());
        assert_eq!(r.human_members(), 2);
        assert_eq!(r.admission_status(), "continued");
        assert!(r.join(Player::new(profile(3), false)).is_err());
    }
    #[test]
    fn recovery_reward_sealed_outside_turn_and_receipt_queue() {
        let mut r = room(true, false);
        r.settings.tactical_inventory = true;
        let i = r.current;
        let j = (i + 1) % 2;
        let owner = r.players[i].id.clone();
        let other = r.players[j].id.clone();
        r.queue.push_back(Reward {
            player: i,
            item: "shield".into(),
            source: "Board".into(),
            number: 1,
        });
        r.queue.push_back(Reward {
            player: i,
            item: "dash".into(),
            source: "Lucky".into(),
            number: 2,
        });
        r.phase = "resolving".into();
        r.resume_roll = true;
        r.process_queue();
        assert_eq!(r.snapshot_for(&owner)["pending"]["remaining"], 1);
        assert!(r.snapshot_for(&other)["pending"]["source"].is_null());
        let receipt = r.decide(i, "keep").unwrap();
        assert_eq!(receipt.item, "sealed");
        assert_eq!(receipt.remaining, 1);
        assert_eq!(
            r.snapshot_for(&owner)["players"][i]["inventory"][0],
            "sealed"
        );
        assert_eq!(r.snapshot_for(&owner)["pending"]["number"], 2);
        r.decide(i, "discard").unwrap();
        assert_eq!(r.current, j);
        assert_eq!(
            r.snapshot_for(&owner)["players"][i]["inventory"][0],
            "sealed"
        );
        assert!(r.snapshot_for(&other)["players"][i]["inventory"]
            .as_array()
            .unwrap()
            .is_empty());
        r.current = i;
        r.phase = "pre_roll".into();
        assert_eq!(
            r.snapshot_for(&owner)["players"][i]["inventory"][0],
            "shield"
        );
    }
    #[test]
    fn recovery_inventory_full_timeout_and_freeze_tile_one() {
        let mut r = room(true, false);
        r.settings.tactical_inventory = true;
        let i = r.current;
        r.players[i].inventory = vec!["shield".into(), "dash".into(), "anchor".into()];
        r.queue.push_back(Reward {
            player: i,
            item: "shield".into(),
            source: "Lucky".into(),
            number: 1,
        });
        r.phase = "resolving".into();
        r.resume_roll = true;
        r.process_queue();
        r.tick(r.deadline);
        assert_eq!(r.players[i].inventory.len(), 3);
        assert!(r.pending.is_none());
        r.players[i].position = 0;
        r.resolve_freeze(i, "trap");
        assert_eq!(r.players[i].freeze, 1);
        r.players[i].freeze = 0;
        r.players[i].position = 1;
        r.resolve_freeze(i, "trap");
        assert!(r.freeze_traps.contains_key(&1));
        r.players[i].position = 100;
        r.resolve_freeze(i, "trap");
        assert_eq!(r.players[i].freeze, 1);
    }
    #[test]
    fn recovery_early_exit_walkover() {
        let mut r = room(false, false);
        let i = r.current;
        let j = (i + 1) % 2;
        let winner = r.players[j].id.clone();
        r.leave(i);
        assert_eq!(r.phase, "game_over");
        assert_eq!(r.rankings, vec![winner]);
        assert_eq!(r.players[j].wins, 1);
        assert!(r.players[i].departed && r.players[i].forfeited);
        r.leave(j);
        assert_eq!(r.human_members(), 0);
    }
    #[test]
    fn v20_invalid_dash_remains_sealed_and_keepable() {
        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        r.settings.tactical_inventory = true;
        let i = r.current;
        let j = (i + 1) % r.players.len();
        r.players[i].position = 0;
        r.players[i].locked = true;
        let previous_used = r.players[i].used;
        r.queue.push_back(Reward {player:i,item:"dash".into(),source:"Lucky".into(),number:1});
        r.phase = "resolving".into();
        r.process_queue();
        let version = r.version;
        let deadline = r.deadline;
        assert!(r.decide(i,"use").unwrap_err().contains("Hardcore Lock"));
        assert_eq!(r.version,version);
        assert_eq!(r.deadline,deadline);
        assert_eq!(r.players[i].position,0);
        assert_eq!(r.players[i].used,previous_used);
        assert!(r.snapshot_for(&r.players[j].id)["pending"]["item"].is_null());
        let receipt = r.decide(i,"keep").unwrap();
        assert_eq!(receipt.item,"sealed");
        assert_eq!(r.players[i].inventory,vec!["dash"]);
        assert!(r.inventory_use_problem(i,"dash").unwrap().contains("tetap tersimpan"));
        let before = r.players[i].used;
        assert!(r.use_inventory(i,0).is_err());
        assert_eq!(r.players[i].inventory.len(),1);
        assert_eq!(r.players[i].used,before);
        r.players[i].position = 80;
        r.players[i].locked = false;
        assert!(r.inventory_use_problem(i,"dash").is_none());
    }

    #[test]
    fn v20_auto_invalid_dash_has_no_fake_use_cue() {
        let mut r = room(true, false);
        clear_timing_fixture(&mut r);
        let i = r.current;
        r.players[i].position = 0;
        r.players[i].locked=true;
        let before = r.players[i].used;
        r.apply_item(i,"dash",None);
        assert_eq!(r.players[i].position,0);
        assert_eq!(r.players[i].used,before);
        let f = r.recent_frames.back().unwrap();
        assert!(f.text.contains("Dash tidak berefek"));
        assert_eq!(f.effect_cue.as_ref().unwrap().origin,"unusable");
        assert!(f.motion.unwrap().duration_ms>0);
        assert!(f.movement.is_none());
    }

    #[test]
    fn v20_finish_cue_follows_landing_and_continue_clock_waits() {
        let mut r = room(false,false);
        clear_timing_fixture(&mut r);
        let i = r.current;
        r.players[i].position=96;
        r.roll_inner(i,Some(4));
        assert_eq!(r.phase,"game_over");
        let m = r.recent_frames.iter().find(|f| f.movement.as_ref().is_some_and(|m|m.to==100)).unwrap();
        let f = r.recent_frames.iter().find(|f| f.effect_cue.as_ref().is_some_and(|c|c.origin=="finish")).unwrap();
        let a=m.motion.unwrap();let b=f.motion.unwrap();
        assert!(b.start_at_ms>=a.start_at_ms+a.duration_ms);
        assert_eq!(b.duration_ms,720);
        let effect=f.effect_state.as_ref().unwrap();
        assert_eq!(effect["rankings"][0],r.players[i].id);
        let viewer=effect["players"].as_array().unwrap().iter().find(|p|p["id"]==r.players[i].id).unwrap();
        assert_eq!(viewer["position"],100);
        assert_eq!(viewer["rolls"],1);
        assert_eq!(viewer["wins"],1);
        assert!(r.continue_deadline>=r.motion_until_ms.div_ceil(1000)+60);
    }

    #[test]
    fn v20_full_bag_invalid_dash_does_not_silently_discard() {
        let mut r = room(true,false);
        clear_timing_fixture(&mut r);
        r.settings.tactical_inventory = true;
        let i = r.current;
        r.players[i].position=0;
        r.players[i].locked=true;
        r.players[i].inventory=vec!["shield".into(),"anchor".into(),"dash".into()];
        r.queue.push_back(Reward {player:i,item:"dash".into(),source:"Lucky".into(),number:2});
        r.phase="resolving".into();
        r.process_queue();
        let v=r.version;
        assert!(r.decide(i,"use").unwrap_err().contains("inventory penuh, pilih Discard"));
        assert!(r.decide(i,"keep").unwrap_err().contains("Inventory penuh"));
        assert!(r.pending.is_some());
        assert_eq!(r.version,v);
        assert_eq!(r.players[i].inventory.len(),3);
        assert_eq!(r.players[i].used,0);
        r.decide(i,"discard").unwrap();
        assert!(r.pending.is_none());
        r.current=i;r.phase="pre_roll".into();r.players[i].position=99;r.players[i].locked=false;
        r.map.snakes.clear();r.map.ladders.clear();r.boxes.clear();
        r.use_inventory(i,2).unwrap();
        assert_eq!(r.players[i].position,100);
        assert!(r.players[i].winner);
        assert_eq!(r.players[i].inventory.len(),2);
    }


    #[test]
    fn v20_dash_tapers_near_finish_and_can_win() {
        for (pos,lo,hi) in [(0,3,8),(1,3,8),(35,3,8),(79,3,8),(80,3,6),(89,3,6),(90,2,4),(94,2,4),(95,1,3),(96,1,3),(97,1,3),(98,1,3),(99,1,3)] {
            assert_eq!(dash_steps(pos),(lo,hi));
            for _ in 0..8 {
                let mut r=room(true,false);
                clear_timing_fixture(&mut r);
                let i=r.current;
                r.players[i].position=pos;r.players[i].locked=false;
                r.friendly_fire=5;
                let rolls=r.players[i].rolls;
                r.apply_item(i,"dash",None);
                let dest=r.players[i].position;
                assert!((pos+(100-pos).min(lo)..=pos+(100-pos).min(hi)).contains(&dest));
                assert_eq!(r.players[i].winner,dest==100);
                assert_eq!(r.players[i].rolls,rolls);
                assert_eq!(r.friendly_fire,5);
                assert_eq!(r.players[i].used,1);
                if dest==100 {
                    let m=r.recent_frames.iter().find(|f|f.movement.as_ref().is_some_and(|m|m.source=="Dash"&&m.to==100)).unwrap();
                    let f=r.recent_frames.iter().find(|f|f.effect_cue.as_ref().is_some_and(|c|c.origin=="finish")).unwrap();
                    let a=m.motion.unwrap();let b=f.motion.unwrap();
                    assert!(b.start_at_ms>=a.start_at_ms+a.duration_ms);
                }
            }
        }
        let mut r=room(true,false);
        clear_timing_fixture(&mut r);
        r.settings.tactical_inventory=true;
        let i=r.current;
        r.players[i].position=99;
        let other=(i+1)%2;
        r.players[other].position=81;
        r.queue.push_back(Reward{player:i,item:"dash".into(),source:"Board".into(),number:1});
        r.phase="resolving".into();
        r.process_queue();
        let receipt=r.decide(i,"use").unwrap();
        assert_eq!(receipt.outcome,"used");
        assert_eq!(receipt.item,"dash");
        assert_eq!(r.players[i].position,100);
        assert!(r.players[i].winner);
        // A finishing Dash in a two-person game ends the match. The last
        // remaining player is ranked but must not receive a fake finish cue.
        assert_eq!(r.phase,"game_over");
        assert_eq!(r.rankings,vec![r.players[i].id.clone(),r.players[other].id.clone()]);
        assert_eq!(r.players[other].position,81);
        assert!(!r.players[other].winner);
        let finish:Vec<_>=r.recent_frames.iter().filter(|f|f.effect_cue.as_ref().is_some_and(|c|c.origin=="finish")).collect();
        assert_eq!(finish.len(),1);
        assert_eq!(finish[0].effect_cue.as_ref().unwrap().player_id,r.players[i].id);
        let movement=r.recent_frames.iter().find(|f|f.movement.as_ref().is_some_and(|m|m.source=="Dash"&&m.to==100)).unwrap();
        let a=movement.motion.unwrap();let b=finish[0].motion.unwrap();
        assert!(b.start_at_ms>=a.start_at_ms+a.duration_ms);
        assert!(r.continue_deadline>=r.motion_until_ms.div_ceil(1000)+60);
    }


    #[test]
    fn v20_effect_strength_bias_does_not_filter_reward_types() {
        let (mut low, mut middle, mut high) = (0,0,0);
        for pos in 0..100 {
            let n=(0..100).filter(|&draw| protection_charges(pos,draw)==2).count();
            let t=(0..100).filter(|&draw| random_freeze_choice(pos,draw)=="trap").count();
            assert_eq!(n,usize::from(upward_chance(pos)));
            assert_eq!(t,n);
            if pos==10 {low=n;} if pos==50 {middle=n;} if pos==90 {high=n;}
        }
        assert_eq!((low,middle,high),(90,50,10));
        // The original configured item weights and hardcore draw pool remain.
        assert_eq!(WEIGHTS,[6,8,7,5,6,8,6,7,7,6,7,6,4,6,6,5]);
        let mut r=room(true,false);
        clear_timing_fixture(&mut r);
        let i=r.current;
        for pos in [10,50,90] {
            r.players[i].position=pos;
            r.players[i].shield=0;r.players[i].trap_shield=0;
            r.apply_item(i,"shield",None);r.apply_item(i,"shield-trap",None);
            assert!((1..=2).contains(&r.players[i].shield));
            assert!((1..=2).contains(&r.players[i].trap_shield));
            // An explicit tactical / fixture freeze outcome still works.
            r.players[i].freeze=0;
            r.apply_item(i,"freeze",Some("self"));
            assert_eq!(r.players[i].freeze,1);
        }
    }

}
