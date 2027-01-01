mod arena;
mod abuse;
mod chat_media;
use arena::{prepare_custom_map, random_arena, ArenaRequest};
mod engine;
mod realtime;
use axum::{
    extract::{ConnectInfo, DefaultBodyLimit, Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use chat_media::{media_bytes, MAX_ACTION_BODY, ROOM_MEDIA_BYTES, SERVER_MEDIA_BYTES};
use engine::*;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
    time::Duration,
};
struct Server {
    rooms: HashMap<String, Room>,
    creation_rate: VecDeque<u64>,
    join_rate: VecDeque<u64>,
    generated_maps: HashMap<String, (Map, u64)>,
    random_rate: VecDeque<u64>,
    invite_rate: VecDeque<u64>,
    live: realtime::LiveRegistry,
    poll_guard: abuse::Guard,
    ip_guard: abuse::Guard,
    trust_cf_proxy: bool,
    changes: tokio::sync::broadcast::Sender<String>,
}
impl Default for Server {
    fn default() -> Self {
        let (changes, _) = tokio::sync::broadcast::channel(256);
        Self {
            rooms: HashMap::new(),
            creation_rate: VecDeque::new(),
            join_rate: VecDeque::new(),
            generated_maps: HashMap::new(),
            random_rate: VecDeque::new(),
            invite_rate: VecDeque::new(),
            live: realtime::LiveRegistry::default(),
            poll_guard: abuse::Guard::default(),
            ip_guard: abuse::Guard::default(),
            trust_cf_proxy: std::env::var("DICE_TRUST_CLOUDFLARE_PROXY").as_deref() == Ok("1"),
            changes,
        }
    }
}
impl Server {
    fn publish(&self, code: &str) {
        let _ = self.changes.send(code.to_owned());
    }
}
type App = Arc<Mutex<Server>>;
type Api = Result<Json<Value>, (StatusCode, Json<Value>)>;
fn fail(code: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    (code, Json(json!({"error":msg.into()})))
}
fn bad(msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    fail(StatusCode::BAD_REQUEST, msg)
}
fn auth(headers: &HeaderMap) -> Result<&str, (StatusCode, Json<Value>)> {
    headers
        .get(header::AUTHORIZATION)
        .and_then(|x| x.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .ok_or_else(|| fail(StatusCode::UNAUTHORIZED, "Session tidak valid"))
}
fn get_room<'a>(
    server: &'a mut Server,
    code: &str,
) -> Result<&'a mut Room, (StatusCode, Json<Value>)> {
    server
        .rooms
        .get_mut(&code.to_ascii_uppercase())
        .ok_or_else(|| {
            fail(
                StatusCode::NOT_FOUND,
                "Room tidak ditemukan atau kedaluwarsa",
            )
        })
}
fn authenticate(room: &mut Room, headers: &HeaderMap) -> Result<usize, (StatusCode, Json<Value>)> {
    let token = auth(headers)?;
    let i = room
        .auth(token)
        .ok_or_else(|| fail(StatusCode::UNAUTHORIZED, "Session tidak valid"))?;
    room.players[i].last_seen = now();
    room.touched = now();
    Ok(i)
}
fn limited(seconds: u64) -> (StatusCode, Json<Value>) {
    (StatusCode::TOO_MANY_REQUESTS, Json(json!({"error":"Terlalu banyak permintaan. Coba lagi sebentar.","retryAfter":seconds})))
}
fn session_key(a: &mut Server, code: &str, headers: &HeaderMap) -> Result<String, (StatusCode, Json<Value>)> {
    let token = auth(headers)?;
    let room = get_room(a, code)?;
    let i = room.auth(token).ok_or_else(|| fail(StatusCode::UNAUTHORIZED,"Session tidak valid"))?;
    Ok(room.players[i].id.clone())
}
async fn peer_guard(State(app): State<App>, req: axum::extract::Request, next: axum::middleware::Next) -> Response {
    if req.uri().path().starts_with("/api/") {
        let wait = {
            let mut a = app.lock().unwrap();
            let ip = req.extensions().get::<ConnectInfo<std::net::SocketAddr>>()
                .and_then(|ConnectInfo(peer)| abuse::peer_ip(*peer, req.headers(), a.trust_cf_proxy));
            ip.and_then(|ip| a.ip_guard.check(&ip.to_string(), now_ms(), abuse::IP_API).err())
        };
        if let Some(wait) = wait { return limited(wait).into_response(); }
    }
    next.run(req).await
}
fn success(room: &Room, i: usize) -> Json<Value> {
    Json(json!({"playerId":room.players[i].id,"state":room.snapshot_for(&room.players[i].id)}))
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Create {
    profile: Profile,
    settings: Settings,
    map_id: String,
    custom_map: Option<Map>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Join {
    profile: Profile,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ActionReq {
    action_id: String,
    match_id: String,
    version: u64,
    action: Action,
}
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
enum Action {
    Ready { ready: bool },
    UpdateProfile { profile: Profile },
    Start {},
    Kick { player_id: String },
    Roll {},
    UseItem { slot: usize },
    ClearInventory {},
    Decision { choice: String },
    Leave {},
    Continue {},
    Rematch {},
    Chat { text: String },
    Emote { name: String },
    Media { mime: String, data: String },
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MapReq {
    map: Map,
}
const EMOTES: [&str; 6] = ["gg", "laugh", "wow", "cry", "fire", "snake"];
async fn config() -> Json<Value> {
    Json(
        json!({"maps":maps(),"powerups":serde_json::from_str::<Value>(include_str!("../powerups.json")).unwrap(),"avatars":AVATARS,"colors":COLORS,"shapes":SHAPES,"emotes":EMOTES,"realtime":"websocket-v1"}),
    )
}
async fn validate_map(Json(mut req): Json<MapReq>) -> Api {
    prepare_custom_map(&mut req.map).map_err(bad)?;
    req.map.id = format!("custom-{}", &random_token()[..10]);
    Ok(Json(json!({"map":req.map})))
}
async fn generate_map(State(app): State<App>, Json(request): Json<ArenaRequest>) -> Api {
    if request
        .theme_id
        .as_ref()
        .is_some_and(|id| !maps().iter().any(|m| &m.id == id))
    {
        return Err(bad("Tema arena tidak dikenal"));
    }
    // Bound generation and retained presets before doing work.
    {
        let mut a = app.lock().map_err(|_| {
            fail(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Server state unavailable",
            )
        })?;
        let t = now();
        a.random_rate.retain(|x| t.saturating_sub(*x) < 60);
        a.generated_maps
            .retain(|_, (_, created)| t.saturating_sub(*created) < 1800);
        if a.random_rate.len() >= 120 || a.generated_maps.len() >= 240 {
            return Err(fail(
                StatusCode::TOO_MANY_REQUESTS,
                "Tunggu sebentar sebelum random ulang",
            ));
        }
        a.random_rate.push_back(t);
    }
    let m = random_arena(&request).map_err(|e| fail(StatusCode::SERVICE_UNAVAILABLE, e))?;
    let mut a = app.lock().map_err(|_| {
        fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Server state unavailable",
        )
    })?;
    if a.generated_maps.len() >= 240 {
        return Err(fail(
            StatusCode::TOO_MANY_REQUESTS,
            "Tunggu sebentar sebelum random ulang",
        ));
    }
    a.generated_maps.insert(m.id.clone(), (m.clone(), now()));
    Ok(Json(json!({"map":m})))
}
async fn create(
    State(app): State<App>,
    headers: HeaderMap,
    Json(mut request): Json<Create>,
) -> Result<Response, (StatusCode, Json<Value>)> {
    request.profile.validate().map_err(bad)?;
    request.settings.validate().map_err(bad)?;
    let mut a = app.lock().unwrap();
    let map = if let Some(mut m) = request.custom_map {
        // Recompute custom-level hazards. Do not trust client-supplied coordinates.
        prepare_custom_map(&mut m).map_err(bad)?;
        m.id = format!("custom-{}", &random_token()[..10]);
        m
    } else if request.map_id.starts_with("random-") {
        a.generated_maps
            .get(&request.map_id)
            .filter(|(_, created)| now().saturating_sub(*created) < 1800)
            .map(|(m, _)| m.clone())
            .ok_or_else(|| bad("Random Arena kedaluwarsa; klik Random ulang"))?
    } else {
        maps()
            .into_iter()
            .find(|m| m.id == request.map_id)
            .ok_or_else(|| bad("Map tidak dikenal"))?
    };
    let t = now();
    a.creation_rate.retain(|x| t.saturating_sub(*x) < 60);
    if a.rooms.len() >= 60 || a.creation_rate.len() >= 30 {
        return Err(fail(
            StatusCode::TOO_MANY_REQUESTS,
            "Server room sedang penuh",
        ));
    }
    a.creation_rate.push_back(t);
    let code = loop {
        let c = random_token()[..6].to_ascii_uppercase();
        if !a.rooms.contains_key(&c) {
            break c;
        }
    };
    let mut host = Player::new(request.profile, false);
    let browser = realtime::browser_id(&headers).unwrap_or_else(random_token);
    host.browser_id = browser.clone();
    let token = host.token.clone();
    let player_id = host.id.clone();
    let room = Room::new(code.clone(), request.settings, map, host);
    let state = room.snapshot_for(&player_id);
    a.rooms.insert(code.clone(), room);
    Ok(realtime::session_response(
        json!({"code":code,"token":token,"playerId":player_id,"state":state}),
        &browser,
    ))
}
async fn join(
    State(app): State<App>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(mut req): Json<Join>,
) -> Result<Response, (StatusCode, Json<Value>)> {
    req.profile.validate().map_err(bad)?;
    let mut a = app.lock().unwrap();
    let t = now();
    a.join_rate.retain(|x| t.saturating_sub(*x) < 60);
    if a.join_rate.len() >= 200 {
        return Err(fail(
            StatusCode::TOO_MANY_REQUESTS,
            "Terlalu banyak percobaan join",
        ));
    }
    a.join_rate.push_back(t);
    let room = get_room(&mut a, &code)?;
    let mut p = Player::new(req.profile, false);
    let browser = realtime::browser_id(&headers).unwrap_or_else(random_token);
    p.browser_id = browser.clone();
    let token = p.token.clone();
    let player_id = p.id.clone();
    room.join(p).map_err(bad)?;
    room.touched = now();
    let result = json!({"code":room.code,"token":token,"playerId":player_id,"state":room.snapshot_for(&player_id)});
    a.publish(&code.to_ascii_uppercase());
    Ok(realtime::session_response(result, &browser))
}
async fn invite(State(app): State<App>, Path(code): Path<String>) -> Api {
    let code = code.to_ascii_uppercase();
    if code.len() != 6 || !code.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Ok(Json(json!({"status":"invalid"})));
    }
    let mut a = app.lock().map_err(|_| {
        fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Server state unavailable",
        )
    })?;
    let t = now();
    a.invite_rate.retain(|x| t.saturating_sub(*x) < 60);
    if a.invite_rate.len() >= 900 {
        return Err(fail(
            StatusCode::TOO_MANY_REQUESTS,
            "Tunggu sebelum cek undangan lagi",
        ));
    }
    a.invite_rate.push_back(t);
    let Some(room) = a.rooms.get(&code) else {
        return Ok(Json(json!({"status":"missing"})));
    };
    if room.human_members() == 0 {
        return Ok(Json(json!({"status":"closed"})));
    }
    let mut members = room
        .players
        .iter()
        .filter(|p| p.member())
        .collect::<Vec<_>>();
    members.sort_by_key(|p| (p.id != room.host_id, p.join_order));
    let roster=members.iter().map(|p|json!({"nickname":p.profile.nickname,"avatar":p.profile.avatar,"color":p.profile.color,"shape":p.profile.shape,"bot":p.bot,"host":p.id==room.host_id})).collect::<Vec<_>>();
    let phase = match room.phase.as_str() {
        "lobby" => "lobby",
        "game_over" => "ended",
        _ => "playing",
    };
    Ok(Json(
        json!({"status":room.admission_status(),"room":{"mapName":room.map.name,"mapKind":if room.map.id.starts_with("custom-") {"custom"} else if room.map.id.starts_with("random-") {"random"} else {"preset"},"mode":room.settings.mode,"phase":phase,"maxPlayers":room.settings.max_players,"occupiedSlots":members.len(),"availableSlots":usize::from(room.settings.max_players).saturating_sub(members.len()),"players":roster}}),
    ))
}
#[derive(Deserialize)]
struct StateQuery {
    since: Option<u64>,
}
async fn state(
    State(app): State<App>,
    Path(code): Path<String>,
    Query(query): Query<StateQuery>,
    headers: HeaderMap,
) -> Api {
    let mut a = app.lock().unwrap();
    let key = session_key(&mut a, &code, &headers)?;
    a.poll_guard.check(&key, now_ms(), abuse::SESSION_POLL).map_err(limited)?;
    let room = get_room(&mut a, &code)?;
    let i = authenticate(room, &headers)?;
    if query.since == Some(room.version) {
        return Ok(Json(
            json!({"unchanged":true,"version":room.version,"serverTimeMs":now_ms()}),
        ));
    }
    Ok(success(room, i))
}
fn chat_add(room: &mut Room, i: usize, kind: &str, text: String, media_id: Option<String>) {
    let prev = room.chat.back().map(|c| c.id).unwrap_or(0);
    let p = &room.players[i].profile;
    room.chat.push_back(Chat {
        id: prev + 1,
        sender: p.nickname.clone(),
        avatar: p.avatar.clone(),
        kind: kind.into(),
        text,
        media_id,
        time: now(),
    });
    while room.chat.len() > 60 {
        if let Some(c) = room.chat.pop_front() {
            if let Some(id) = c.media_id {
                room.media.remove(&id);
            }
        }
    }
    room.version += 1;
}
async fn action(
    State(app): State<App>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(req): Json<ActionReq>,
) -> Api {
    if req.action_id.len() < 8
        || req.action_id.len() > 64
        || !req
            .action_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(bad("Action ID tidak valid"));
    }
    let mut a = app.lock().unwrap();
    let total_media = if matches!(&req.action, Action::Media { .. }) {
        a.rooms
            .values()
            .flat_map(|r| r.media.values())
            .map(|m| m.data.len())
            .sum::<usize>()
    } else {
        0
    };
    let guard_key = session_key(&mut a, &code, &headers)?;
    if !matches!(&req.action, Action::Leave {}) {
        if let Some(wait) = a.poll_guard.blocked(&guard_key, now_ms()) { return Err(limited(wait)); }
    }
    let room = get_room(&mut a, &code)?;
    let i = authenticate(room, &headers)?;
    let t = now();
    let is_chat = matches!(
        &req.action,
        Action::Chat { .. } | Action::Emote { .. } | Action::Media { .. }
    );
    {
        let p = &mut room.players[i];
        let rate = if is_chat {
            &mut p.chat_rate
        } else {
            &mut p.rate
        };
        rate.retain(|x| t.saturating_sub(*x) < 10);
        if rate.len() >= 20 {
            return Err(fail(
                StatusCode::TOO_MANY_REQUESTS,
                "Terlalu banyak aksi; coba lagi",
            ));
        }
        rate.push_back(t);
    }
    if room.players[i].action_ids.contains(&req.action_id)
        || room.players[i].chat_action_ids.contains(&req.action_id)
    {
        return Ok(success(room, i));
    }
    if req.match_id != room.match_id
        || (!is_chat && !(room.gameplay_version..=room.version).contains(&req.version))
    {
        return Err(fail(
            StatusCode::CONFLICT,
            "State berubah, sinkronkan dan coba kembali",
        ));
    }
    // The client can show immediate press feedback, but cannot advance shared
    // gameplay before the common presentation timeline has finished.
    if room.motion_until_ms > now_ms()
        && matches!(
            &req.action,
            Action::Roll {}
                | Action::UseItem { .. }
                | Action::Decision { .. }
                | Action::ClearInventory {}
                | Action::Continue {}
                | Action::Rematch {}
        )
    {
        return Err(fail(
            StatusCode::CONFLICT,
            "Gerakan masih berlangsung; tunggu sampai selesai",
        ));
    }
    let id = room.players[i].id.clone();
    let mut leave = false;
    let mut receipt: Option<RewardReceipt> = None;
    match req.action {
        Action::Ready { ready } => {
            if room.phase != "lobby" {
                return Err(bad("Ready hanya di lobby"));
            }
            if room.players[i].id == room.host_id {
                return Err(bad("Host tidak perlu Ready"));
            }
            if !ready {
                return Err(bad(
                    "Ready tidak bisa dibatalkan; status dikunci sampai match dimulai",
                ));
            }
            if !room.players[i].ready {
                room.players[i].ready = true;
                room.note(format!("{} ready", room.players[i].profile.nickname));
            }
        }
        Action::UpdateProfile { mut profile } => {
            if room.phase != "lobby" {
                return Err(bad("Profil dikunci setelah start"));
            }
            profile.validate().map_err(bad)?;
            room.assign_profile(&mut profile, Some(i)).map_err(bad)?;
            room.players[i].profile = profile;
            room.note("Profil diperbarui".into());
        }
        Action::Start {} => room.start(i).map_err(bad)?,
        Action::Kick { player_id } => {
            if room.phase != "lobby" || id != room.host_id || id == player_id {
                return Err(bad("Kick hanya host di lobby"));
            }
            let j = room
                .idx(&player_id)
                .ok_or_else(|| bad("Target tidak ditemukan"))?;
            room.leave(j);
        }
        Action::Roll {} => room.roll(i).map_err(bad)?,
        Action::UseItem { slot } => receipt = Some(room.use_inventory(i, slot).map_err(bad)?),
        Action::ClearInventory {} => room.clear_inventory(i).map_err(bad)?,
        Action::Decision { choice } => receipt = Some(room.decide(i, &choice).map_err(bad)?),
        Action::Leave {} => {
            room.leave(i);
            leave = true;
        }
        Action::Continue {} => room.continue_match(i).map_err(bad)?,
        Action::Rematch {} => room.rematch(i).map_err(bad)?,
        Action::Chat { text } => {
            let text = text.trim().to_string();
            if text.is_empty() || text.chars().count() > 300 || text.chars().any(|x| x.is_control())
            {
                return Err(bad("Chat 1–300 karakter, tanpa karakter kontrol"));
            }
            chat_add(room, i, "text", text, None);
        }
        Action::Emote { name } => {
            if !EMOTES.contains(&name.as_str()) {
                return Err(bad("Emote tidak dikenal"));
            }
            chat_add(room, i, "emote", name, None);
        }
        Action::Media { mime, data } => {
            let media = media_bytes(&mime, &data).map_err(bad)?;
            let total: usize = room.media.values().map(|m| m.data.len()).sum();
            if total + media.data.len() > ROOM_MEDIA_BYTES {
                return Err(bad("Kuota media room 24 MB penuh; pesan lama akan bergeser setelah chat berikutnya"));
            }
            if total_media + media.data.len() > SERVER_MEDIA_BYTES {
                return Err(fail(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "Kapasitas media server penuh; coba lagi nanti",
                ));
            }
            let id = random_token();
            room.media.insert(id.clone(), media);
            chat_add(room, i, "media", "GIF / WebP".into(), Some(id));
        }
    }
    let key = code.to_ascii_uppercase();
    if leave || room.human_members() == 0 || room.idx(&id).is_none_or(|j| room.players[j].departed)
    {
        if room.human_members() == 0 {
            a.rooms.remove(&key);
        }
        a.poll_guard.remove(&guard_key);
        a.publish(&key);
        return Ok(Json(json!({"left":true})));
    }
    // The start operation can shuffle indexes; use the stable player ID again.
    let ix = room.idx(&id).ok_or_else(|| bad("Pemain sudah tidak ada"))?;
    let p = &mut room.players[ix];
    let ids = if is_chat {
        &mut p.chat_action_ids
    } else {
        p.action_receipt = receipt.clone();
        &mut p.action_ids
    };
    ids.push_back(req.action_id);
    while ids.len() > 128 {
        ids.pop_front();
    }
    let mut result = success(room, ix).0;
    if let Some(receipt) = receipt {
        result["rewardReceipt"] = json!(receipt);
    }
    a.publish(&key);
    Ok(Json(result))
}
async fn replay(State(app): State<App>, Path(code): Path<String>, headers: HeaderMap) -> Api {
    let mut a = app.lock().unwrap();
    let room = get_room(&mut a, &code)?;
    authenticate(room, &headers)?;
    Ok(Json(
        json!({"matchId":room.match_id,"map":room.map,"players":room.players.iter().map(|p|json!({"id":p.id,"profile":p.profile})).collect::<Vec<_>>(),"frames":room.replay,"rankings":room.rankings}),
    ))
}
async fn media(
    State(app): State<App>,
    Path((code, id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let mut a = app.lock().unwrap();
    let found = get_room(&mut a, &code).and_then(|room| {
        authenticate(room, &headers)?;
        room.media
            .get(&id)
            .cloned()
            .ok_or_else(|| fail(StatusCode::NOT_FOUND, "Media tidak ditemukan"))
    });
    match found {
        Ok(m) => (
            [
                (header::CONTENT_TYPE, m.mime),
                (header::CACHE_CONTROL, "private, max-age=600".to_string()),
                (header::X_CONTENT_TYPE_OPTIONS, "nosniff".into()),
            ],
            m.data,
        )
            .into_response(),
        Err(e) => e.into_response(),
    }
}
async fn index() -> Html<&'static str> {
    Html(include_str!("../web/index.html"))
}
async fn js() -> Response {
    (
        [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
        include_str!("../web/app.js"),
    )
        .into_response()
}
async fn css() -> Response {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        include_str!("../web/style.css"),
    )
        .into_response()
}
async fn emote(Path(name): Path<String>) -> Response {
    let bytes: &'static [u8] = match name.as_str() {
        "gg.gif" => include_bytes!("../web/emotes/gg.gif"),
        "laugh.gif" => include_bytes!("../web/emotes/laugh.gif"),
        "wow.gif" => include_bytes!("../web/emotes/wow.gif"),
        "cry.gif" => include_bytes!("../web/emotes/cry.gif"),
        "fire.gif" => include_bytes!("../web/emotes/fire.gif"),
        "snake.gif" => include_bytes!("../web/emotes/snake.gif"),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    (
        [
            (header::CONTENT_TYPE, "image/gif"),
            (header::CACHE_CONTROL, "public, max-age=86400"),
        ],
        bytes,
    )
        .into_response()
}
async fn security_headers(req: axum::extract::Request, next: axum::middleware::Next) -> Response {
    let host = req
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .filter(|h| {
            h.len() < 256
                && !h.is_empty()
                && h.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b".:-[]".contains(&b))
        })
        .map(str::to_owned);
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    h.insert(header::X_CONTENT_TYPE_OPTIONS, "nosniff".parse().unwrap());
    h.insert("x-frame-options", "DENY".parse().unwrap());
    h.insert("referrer-policy", "no-referrer".parse().unwrap());
    h.insert(
        "permissions-policy",
        "camera=(), microphone=(), geolocation=()".parse().unwrap(),
    );
    h.insert(
        "strict-transport-security",
        HeaderValue::from_static("max-age=31536000"),
    );
    let mut connect = "connect-src 'self' wss://dice.tch.my.id".to_string();
    if let Some(host) = host {
        let local = host == "localhost"
            || host.starts_with("localhost:")
            || host == "127.0.0.1"
            || host.starts_with("127.0.0.1:")
            || host == "[::1]"
            || host.starts_with("[::1]:");
        if local {
            connect.push_str(&format!(" ws://{host}"));
        } else {
            connect.push_str(&format!(" wss://{host}"));
        }
    }
    if let Ok(csp)=HeaderValue::from_str(&format!("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; {connect}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")){
        h.insert("content-security-policy",csp);
    }
    if !h.contains_key(header::CACHE_CONTROL) {
        h.insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    }
    res
}
#[tokio::main]
async fn main() {
    for m in maps() {
        m.validate().expect("Map invalid")
    }
    let app = Arc::new(Mutex::new(Server::default()));
    let timer = app.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_millis(300)).await;
            let mut s = timer.lock().unwrap();
            let t = now();
            let mut changed = Vec::new();
            s.rooms.retain(|code, r| {
                let keep = r.human_members() > 0 && t.saturating_sub(r.touched) < 300;
                if !keep {
                    changed.push(code.clone());
                }
                keep
            });
            s.live.expire(t);
            s.poll_guard.prune(now_ms());
            s.ip_guard.prune(now_ms());
            s.generated_maps
                .retain(|_, (_, created)| t.saturating_sub(*created) < 1800);
            for (code, r) in s.rooms.iter_mut() {
                let before = r.version;
                r.tick(t);
                if r.version != before || r.human_members() == 0 {
                    changed.push(code.clone());
                }
            }
            s.rooms.retain(|_, r| r.human_members() > 0);
            for code in changed {
                s.publish(&code);
            }
        }
    });
    let router = Router::new()
        .route("/", get(index))
        .route("/app.js", get(js))
        .route("/style.css", get(css))
        .route("/emotes/{name}", get(emote))
        .route("/health", get(|| async { "ok" }))
        .route("/api/config", get(config))
        .route("/api/map/validate", post(validate_map))
        .route("/api/map/random", post(generate_map))
        .route("/api/rooms", post(create))
        .route("/api/invite/{code}", get(invite))
        .route("/api/live-ticket/{code}", post(realtime::issue_ticket))
        .route("/api/live/{code}", get(realtime::connect))
        .route("/api/join/{code}", post(join))
        .route("/api/state/{code}", get(state))
        .route(
            "/api/action/{code}",
            post(action).layer(DefaultBodyLimit::max(MAX_ACTION_BODY)),
        )
        .route("/api/replay/{code}", get(replay))
        .route("/api/media/{code}/{id}", get(media))
        .layer(DefaultBodyLimit::max(850_000))
        .layer(axum::middleware::from_fn_with_state(app.clone(), peer_guard))
        .layer(axum::middleware::from_fn(security_headers))
        .with_state(app);
    let bind = std::env::var("BIND").unwrap_or_else(|_| "0.0.0.0:8080".into());
    let listener = tokio::net::TcpListener::bind(&bind)
        .await
        .expect("Bind gagal");
    println!(
        "DICE-CUBE V8 — http://localhost:{} (Rust server)",
        listener.local_addr().unwrap().port()
    );
    axum::serve(listener, router.into_make_service_with_connect_info::<std::net::SocketAddr>()).await.unwrap();
}
