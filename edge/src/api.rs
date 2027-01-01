//! Edge request adapter using the synchronized authoritative game engine.
use crate::{
    arena::{prepare_custom_map, random_arena, ArenaRequest},
    chat_media::{media_bytes, ROOM_MEDIA_BYTES},
    engine::*,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

type Api = Result<Value, ApiError>;
#[derive(Debug)]
struct ApiError {
    status: u16,
    message: String,
}
fn fail(status: u16, msg: impl Into<String>) -> ApiError {
    ApiError {
        status,
        message: msg.into(),
    }
}
fn bad(msg: impl Into<String>) -> ApiError {
    fail(400, msg)
}
fn parse<T: serde::de::DeserializeOwned>(body: Value) -> Result<T, ApiError> {
    serde_json::from_value(body).map_err(|e| fail(422, format!("Payload tidak valid: {e}")))
}
#[derive(Clone, Debug, Serialize, Deserialize)]
struct MediaMeta {
    mime: String,
    size: usize,
}
#[derive(Serialize, Deserialize)]
struct StoredRoom {
    room: Room,
    catalog: BTreeMap<String, MediaMeta>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    op: String,
    #[serde(default)]
    body: Value,
    code: Option<String>,
    stored: Option<String>,
    token: Option<String>,
    since: Option<u64>,
    generated: Option<Map>,
    media_id: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reply {
    status: u16,
    body: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    stored: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    upload: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    media_mime: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    removed: Vec<String>,
}
impl Reply {
    fn result(result: Api) -> Self {
        let (status, body) = match result {
            Ok(v) => (200, v),
            Err(e) => (e.status, json!({"error":e.message})),
        };
        Self {
            status,
            body,
            stored: None,
            upload: None,
            media_mime: None,
            removed: vec![],
        }
    }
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

fn success(room: &Room, i: usize) -> Value {
    json!({"playerId":room.players[i].id,"state":room.snapshot_for(&room.players[i].id)})
}
fn config() -> Value {
    json!({"maps":maps(),"powerups":serde_json::from_str::<Value>(include_str!("../powerups.json")).expect("bundled powerups"),"avatars":AVATARS,"colors":COLORS,"shapes":SHAPES,"emotes":EMOTES,"realtime":"polling-v1"})
}
fn validate(body: Value) -> Api {
    let mut req: MapReq = parse(body)?;
    prepare_custom_map(&mut req.map).map_err(bad)?;
    req.map.id = format!("custom-{}", &random_token()[..10]);
    Ok(json!({"map":req.map}))
}
fn random(body: Value) -> Api {
    let request: ArenaRequest = parse(body)?;
    if request
        .theme_id
        .as_ref()
        .is_some_and(|id| !maps().iter().any(|m| &m.id == id))
    {
        return Err(bad("Tema arena tidak dikenal"));
    }
    let map = random_arena(&request).map_err(|e| fail(503, e))?;
    Ok(json!({"map":map}))
}
fn create(req: Request) -> Reply {
    let result = (|| -> Result<(Value, StoredRoom), ApiError> {
        let mut body: Create = parse(req.body)?;
        body.profile.validate().map_err(bad)?;
        body.settings.validate().map_err(bad)?;
        let map = if let Some(mut m) = body.custom_map {
            prepare_custom_map(&mut m).map_err(bad)?;
            m.id = format!("custom-{}", &random_token()[..10]);
            m
        } else if body.map_id.starts_with("random-") {
            req.generated
                .filter(|m| m.id == body.map_id)
                .ok_or_else(|| bad("Random Arena kedaluwarsa; klik Acak lagi"))?
        } else {
            maps()
                .into_iter()
                .find(|m| m.id == body.map_id)
                .ok_or_else(|| bad("Map tidak dikenal"))?
        };
        let code = req
            .code
            .ok_or_else(|| fail(500, "Kode room tidak tersedia"))?;
        let host = Player::new(body.profile, false);
        let token = host.token.clone();
        let id = host.id.clone();
        let room = Room::new(code.clone(), body.settings, map, host);
        let response =
            json!({"code":code,"token":token,"playerId":id,"state":room.snapshot_for(&id)});
        Ok((
            response,
            StoredRoom {
                room,
                catalog: BTreeMap::new(),
            },
        ))
    })();
    match result {
        Ok((body, s)) => {
            let mut r = Reply::result(Ok(body));
            match serde_json::to_string(&s) {
                Ok(value) => r.stored = Some(value),
                Err(_) => return Reply::result(Err(fail(500, "State serialization failed"))),
            }
            r
        }
        Err(e) => Reply::result(Err(e)),
    }
}
fn join(room: &mut Room, body: Value) -> Api {
    let mut req: Join = parse(body)?;
    req.profile.validate().map_err(bad)?;
    let player = Player::new(req.profile, false);
    let token = player.token.clone();
    let id = player.id.clone();
    room.join(player).map_err(bad)?;
    room.touched = now();
    Ok(json!({"code":room.code,"token":token,"playerId":id,"state":room.snapshot_for(&id)}))
}
fn chat_add(
    room: &mut Room,
    catalog: &mut BTreeMap<String, MediaMeta>,
    removed: &mut Vec<String>,
    i: usize,
    kind: &str,
    text: String,
    media_id: Option<String>,
) {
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
                catalog.remove(&id);
                removed.push(id)
            }
        }
    }
    room.version += 1;
}
struct ActionContext<'a> {
    room: &'a mut Room,
    catalog: &'a mut BTreeMap<String, MediaMeta>,
    removed: &'a mut Vec<String>,
    upload: &'a mut Option<String>,
    i: usize,
    req: ActionReq,
}
fn action(context: ActionContext<'_>) -> Api {
    let ActionContext {
        room,
        catalog,
        removed,
        upload,
        i,
        req,
    } = context;
    if req.action_id.len() < 8
        || req.action_id.len() > 64
        || !req
            .action_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(bad("Action ID tidak valid"));
    }
    let t = now();
    let is_chat = matches!(&req.action, Action::Chat { .. } | Action::Emote { .. } | Action::Media { .. });
    {
        let p = &mut room.players[i];
        let rate = if is_chat { &mut p.chat_rate } else { &mut p.rate };
        rate.retain(|x| t.saturating_sub(*x) < 10);
        if rate.len() >= 20 {
            return Err(fail(429, "Terlalu banyak aksi; coba lagi"));
        }
        rate.push_back(t);
    }
    if room.players[i].action_ids.contains(&req.action_id) || room.players[i].chat_action_ids.contains(&req.action_id) {
        return Ok(success(room, i));
    }
    if req.match_id != room.match_id || (!is_chat && !(room.gameplay_version..=room.version).contains(&req.version)) {
        return Err(fail(409, "State berubah, sinkronkan dan coba kembali"));
    }
    if room.motion_until_ms > now_ms() && matches!(&req.action, Action::Roll {} | Action::UseItem { .. } | Action::Decision { .. } | Action::ClearInventory {} | Action::Continue {} | Action::Rematch {}) {
        return Err(fail(409, "Gerakan masih berlangsung; tunggu sampai selesai"));
    }
    let id = room.players[i].id.clone();
    let mut leave = false;
    let mut receipt: Option<RewardReceipt> = None;
    match req.action {
        Action::Ready { ready } => {
            if room.phase != "lobby" {
                return Err(bad("Ready hanya di lobby"));
            }
            if room.players[i].id == room.host_id { return Err(bad("Host tidak perlu Ready")); }
            if !ready { return Err(bad("Ready tidak bisa dibatalkan; status dikunci sampai match dimulai")); }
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
            chat_add(room, catalog, removed, i, "text", text, None);
        }
        Action::Emote { name } => {
            if !EMOTES.contains(&name.as_str()) {
                return Err(bad("Emote tidak dikenal"));
            }
            chat_add(room, catalog, removed, i, "emote", name, None);
        }
        Action::Media { mime, data } => {
            let media = media_bytes(&mime, &data).map_err(bad)?;
            let total: usize = catalog.values().map(|m| m.size).sum();
            if total + media.data.len() > ROOM_MEDIA_BYTES {
                return Err(bad(
                    "Kuota media room 24 MB penuh; tunggu pesan lama bergeser",
                ));
            }
            let id = random_token();
            catalog.insert(
                id.clone(),
                MediaMeta {
                    mime: media.mime,
                    size: media.data.len(),
                },
            );
            *upload = Some(id.clone());
            chat_add(
                room,
                catalog,
                removed,
                i,
                "media",
                "GIF / WebP".into(),
                Some(id),
            );
        }
    }
    if leave {
        return Ok(json!({"left":true}));
    }
    // The start operation can shuffle indexes; use the stable player ID again.
    let ix = room.idx(&id).ok_or_else(|| bad("Pemain sudah tidak ada"))?;
    let p = &mut room.players[ix];
    let ids = if is_chat { &mut p.chat_action_ids } else { p.action_receipt = receipt.clone(); &mut p.action_ids };
    ids.push_back(req.action_id);
    while ids.len() > 128 { ids.pop_front(); }
    let mut result = success(room, ix);
    if let Some(receipt) = receipt { result["rewardReceipt"] = json!(receipt); }
    Ok(result)
}

fn invite(room: &Room) -> Value {
    if room.human_members() == 0 { return json!({"status":"closed"}); }
    let mut members = room.players.iter().filter(|p|p.member()).collect::<Vec<_>>();
    members.sort_by_key(|p|(p.id != room.host_id,p.join_order));
    let roster=members.iter().map(|p|json!({"nickname":p.profile.nickname,"avatar":p.profile.avatar,"color":p.profile.color,"shape":p.profile.shape,"bot":p.bot,"host":p.id==room.host_id})).collect::<Vec<_>>();
    let phase = match room.phase.as_str() { "lobby"=>"lobby", "game_over"=>"ended", _=>"playing" };
    json!({"status":room.admission_status(),"room":{"mapName":room.map.name,"mapKind":if room.map.id.starts_with("custom-") {"custom"} else if room.map.id.starts_with("random-") {"random"} else {"preset"},"mode":room.settings.mode,"phase":phase,"maxPlayers":room.settings.max_players,"occupiedSlots":members.len(),"availableSlots":usize::from(room.settings.max_players).saturating_sub(members.len()),"players":roster}})
}

fn room_request(req: Request) -> Reply {
    let Some(stored) = req.stored else {
        return Reply::result(Err(fail(404, "Room tidak ditemukan atau kedaluwarsa")));
    };
    let Ok(mut state) = serde_json::from_str::<StoredRoom>(&stored) else {
        return Reply::result(Err(fail(500, "State tidak valid")));
    };
    state.room.migrate_legacy();
    let before_version = state.room.version;
    let before_touch = state.room.touched;
    let mut upload = None;
    let mut removed = vec![];
    let mut mime = None;
    let result = (|| -> Api {
        let room = &mut state.room;
        if req.op == "invite" { return Ok(invite(room)); }
        if req.op == "join" {
            return join(room, req.body);
        }
        let token = req
            .token
            .as_deref()
            .ok_or_else(|| fail(401, "Session tidak valid"))?;
        let i = room
            .auth(token)
            .ok_or_else(|| fail(401, "Session tidak valid"))?;
        let time = now();
        if time.saturating_sub(room.players[i].last_seen) >= 8 {
            room.players[i].last_seen = time;
            room.touched = time
        }
        if req.op == "state" || req.op == "action" {
            room.tick(time)
        }
        // Tick can forfeit a player or migrate host but cannot reorder a started match.
        let i = room
            .auth(token)
            .ok_or_else(|| fail(401, "Session tidak valid"))?;
        match req.op.as_str() {
            "state" => {
                if req.since == Some(room.version) {
                    Ok(json!({"unchanged":true,"version":room.version}))
                } else {
                    Ok(success(room, i))
                }
            }
            "action" => action(ActionContext {
                room,
                catalog: &mut state.catalog,
                removed: &mut removed,
                upload: &mut upload,
                i,
                req: parse(req.body)?,
            }),
            "replay" => Ok(
                json!({"matchId":room.match_id,"map":room.map,"players":room.players.iter().map(|p|json!({"id":p.id,"profile":p.profile})).collect::<Vec<_>>(),"frames":room.replay,"rankings":room.rankings}),
            ),
            "media" => {
                let id = req.media_id.ok_or_else(|| bad("Media tidak dikenal"))?;
                let m = state
                    .catalog
                    .get(&id)
                    .ok_or_else(|| fail(404, "Media tidak ditemukan"))?;
                mime = Some(m.mime.clone());
                Ok(json!({"mediaId":id}))
            }
            _ => Err(fail(404, "Endpoint tidak dikenal")),
        }
    })();
    let ok = result.is_ok();
    let mut reply = Reply::result(result);
    // Persist successful requests if mutation or heartbeat; errors never expose internal state.
    // A stale action may have triggered a tick; committing the tick is safe, but never commit
    // a failed media upload or partially applied action.
    if ok
        && (state.room.version != before_version
            || state.room.touched != before_touch
            || req.op == "action"
            || req.op == "join")
    {
        // Motion-enabled frames are larger than legacy frames. Keep the
        // recent presentation ring intact and sacrifice only capped historical
        // replay before rejecting a legitimate move for D1 size.
        loop {
            match serde_json::to_string(&state) {
                Ok(value) if value.len() <= 1_750_000 => {
                    reply.stored = Some(value);
                    if reply.body.get("state").is_some() {
                        reply.body["state"]["replayCount"] = json!(state.room.replay.len());
                    }
                    break;
                }
                Ok(_) if !state.room.replay.is_empty() => {
                    let keep = state.room.replay.len().saturating_sub(64);
                    state.room.replay.truncate(keep);
                }
                _ => return Reply::result(Err(fail(507, "Batas penyimpanan room tercapai"))),
            }
        }
        reply.upload = upload;
        reply.removed = removed;
    }
    reply.media_mime = mime;
    reply
}
pub fn dispatch(req: Request) -> Reply {
    match req.op.as_str() {
        "config" => Reply::result(Ok(config())),
        "random" => Reply::result(random(req.body)),
        "validate" => Reply::result(validate(req.body)),
        "create" => create(req),
        // Internal Durable Object alarm only. The public HTTP Worker never
        // exposes this operation and it must not refresh the room heartbeat.
        "maintenance" => {
            let Some(stored) = req.stored else {
                return Reply::result(Err(fail(404, "Room tidak ditemukan")));
            };
            let Ok(mut state) = serde_json::from_str::<StoredRoom>(&stored) else {
                return Reply::result(Err(fail(500, "State tidak valid")));
            };
            state.room.migrate_legacy();
            let before = state.room.version;
            // Only advance the post-match Continue window. Ordinary turns
            // are still advanced by active polling in the Edge transport.
            if state.room.phase == "game_over" {
                state.room.tick(now());
            }
            let closed = state.room.human_members() == 0;
            let mut r = Reply::result(Ok(json!({"closed":closed})));
            if !closed && state.room.version != before {
                match serde_json::to_string(&state) {
                    Ok(value) if value.len() <= 1_750_000 => r.stored = Some(value),
                    _ => return Reply::result(Err(fail(507, "Batas penyimpanan room tercapai"))),
                }
            }
            r
        }
        "join" | "state" | "action" | "replay" | "media" | "invite" => room_request(req),
        _ => Reply::result(Err(fail(404, "Endpoint tidak dikenal"))),
    }
}
