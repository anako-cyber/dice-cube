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
    #[cfg(target_arch = "wasm32")]
    {
        unsafe { crate::rung_now() as u64 }
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs()
    }
}
pub fn random_token() -> String {
    format!("{:032x}", OsRng.r#gen::<u128>())
}
fn rng(lo: u8, hi: u8) -> u8 {
    OsRng.gen_range(lo..=hi)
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
            (Self::Relaxed, true) => 6,
            (Self::Normal, true) => 4,
            (Self::Fast, true) => 2,
            (Self::Relaxed, false) => 60,
            (Self::Normal, false) => 45,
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
        if self.nickname.is_empty()
            || self.nickname.chars().count() > 20
            || self.nickname.chars().any(|c| c.is_control())
            || !AVATARS.contains(&self.avatar.as_str())
            || !COLORS.contains(&self.color.as_str())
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
    pub inventory: Vec<String>,
    pub shield: u8,
    pub trap_shield: u8,
    pub reverse: u8,
    pub break_ladder: u8,
    pub freeze: u8,
    pub extra: u8,
    pub anchor: bool,
    pub charm: u8,
    pub heavy: u8,
    pub lucky_chance: f64,
    pub rolls: u32,
    pub turns: u32,
    pub boxes: u32,
    pub used: u32,
    pub snakes: u32,
    pub ladders: u32,
    pub traps: u32,
    pub skipped: u32,
    pub token: String,
    pub last_seen: u64,
    pub missed_turns: u8,
    pub shield_birth: Option<u32>,
    pub trap_birth: Option<u32>,
    pub anchor_birth: u32,
    pub action_ids: VecDeque<String>,
    pub rate: VecDeque<u64>,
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
            inventory: vec![],
            shield: 0,
            trap_shield: 0,
            reverse: 0,
            break_ladder: 0,
            freeze: 0,
            extra: 0,
            anchor: false,
            charm: 0,
            heavy: 0,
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
            last_seen: now(),
            missed_turns: 0,
            shield_birth: None,
            trap_birth: None,
            anchor_birth: 0,
            action_ids: VecDeque::new(),
            rate: VecDeque::new(),
        }
    }
    pub fn active(&self) -> bool {
        !self.winner && !self.forfeited
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Trap {
    pub owner_id: String,
    pub armed: bool,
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
    pub movement: Option<Movement>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pending {
    pub player_id: String,
    pub item: String,
    pub kind: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
struct Reward {
    player: usize,
    item: String,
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
    pub version: u64,
    pub match_id: String,
    pub current: usize,
    pub replay: Vec<Frame>,
    recent_frames: VecDeque<Frame>,
    #[serde(skip)]
    pub media: BTreeMap<String, Media>,
    queue: VecDeque<Reward>,
    resume_roll: bool,
    acted: bool,
    action_count: u8,
    extra_count: u8,
    pub touched: u64,
}
impl Room {
    pub fn new(code: String, settings: Settings, map: Map, host: Player) -> Self {
        let host_id = host.id.clone();
        let mut r = Self {
            code,
            settings,
            map,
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
            version: 1,
            match_id: random_token(),
            current: 0,
            replay: vec![],
            recent_frames: VecDeque::with_capacity(48),
            media: BTreeMap::new(),
            queue: VecDeque::new(),
            resume_roll: false,
            acted: false,
            action_count: 0,
            extra_count: 0,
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
            .find(|(c, s)| {
                !self
                    .players
                    .iter()
                    .any(|p| p.profile.color == **c && p.profile.shape == *s)
            })
            .map(|(c, s)| (c.to_string(), s.to_string()))
    }
    pub fn join(&mut self, player: Player) -> Result<(), String> {
        if self.phase != "lobby" || self.players.len() >= self.settings.max_players as usize {
            return Err("Room penuh atau match sudah dimulai".into());
        }
        self.check_profile(&player.profile, None)?;
        let name = player.profile.nickname.clone();
        self.players.push(player);
        self.note(format!("{name} bergabung"));
        Ok(())
    }
    pub fn check_profile(&self, p: &Profile, except: Option<usize>) -> Result<(), String> {
        if self.players.iter().enumerate().any(|(i, x)| {
            Some(i) != except
                && (x.profile.nickname.eq_ignore_ascii_case(&p.nickname)
                    || (x.profile.color == p.color && x.profile.shape == p.shape))
        }) {
            return Err("Nickname atau kombinasi warna/bentuk sudah digunakan".into());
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
        self.players.iter().position(|p| !p.bot && p.token == token)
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
        if let Some(obj) = v.as_object_mut() {
            for key in [
                "current",
                "replay",
                "queue",
                "resumeRoll",
                "acted",
                "actionCount",
                "extraCount",
                "touched",
            ] {
                obj.remove(key);
            }
        }
        v["currentId"] = serde_json::json!(self.current_id());
        v["replayCount"] = serde_json::json!(self.replay.len());
        v["recentFrames"] = serde_json::json!(self.recent_frames);
        if let Some(players) = v["players"].as_array_mut() {
            for p in players {
                if let Some(obj) = p.as_object_mut() {
                    for key in [
                        "token",
                        "lastSeen",
                        "missedTurns",
                        "shieldBirth",
                        "trapBirth",
                        "anchorBirth",
                        "actionIds",
                        "rate",
                    ] {
                        obj.remove(key);
                    }
                }
                p["inventoryCount"] =
                    serde_json::json!(p["inventory"].as_array().map(|a| a.len()).unwrap_or(0));
                if p["id"].as_str() != Some(viewer) {
                    p["inventory"] = serde_json::json!([]);
                    p["luckyChance"] = serde_json::Value::Null;
                }
            }
        }
        // A Mystery Box is blind even for its owner. Reveal only after Keep/Use.
        // Freeze's second-stage choice is already an activated effect.
        if v["pending"].is_object()
            && (v["pending"]["kind"].as_str() == Some("reward")
                || v["pending"]["playerId"].as_str() != Some(viewer))
        {
            v["pending"]["item"] = serde_json::Value::Null;
        }
        v
    }
    pub fn note(&mut self, text: String) {
        self.record_event(text, None);
    }

    // The client gets a bounded, ordered, authoritative motion timeline.
    // It never generates or mutates gameplay state.
    fn record_event(&mut self, text: String, movement: Option<Movement>) {
        self.version += 1;
        self.log.push_back(text.clone());
        while self.log.len() > 75 {
            self.log.pop_front();
        }
        if self.phase != "lobby" {
            let frame = Frame {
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
                movement,
            };
            if self.recent_frames.len() >= 48 {
                self.recent_frames.pop_front();
            }
            self.recent_frames.push_back(frame.clone());
            if self.replay.len() < 1200 {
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
        self.players.shuffle(&mut OsRng);
        self.match_id = random_token();
        self.turn = 1;
        self.current = 0;
        self.phase = "pre_roll".into();
        self.dice = None;
        self.roll_number = 0;
        self.friendly_fire = 0;
        self.bombs.clear();
        self.freeze_traps.clear();
        self.boxes.clear();
        self.rankings.clear();
        self.forfeit_rank.clear();
        self.replay.clear();
        self.recent_frames.clear();
        self.queue.clear();
        self.pending = None;
        for p in &mut self.players {
            p.position = 0;
            p.locked = self.settings.hardcore;
            p.winner = false;
            p.forfeited = false;
            p.inventory.clear();
            p.shield = 0;
            p.trap_shield = 0;
            p.reverse = 0;
            p.break_ladder = 0;
            p.freeze = 0;
            p.extra = 0;
            p.anchor = false;
            p.charm = 0;
            p.heavy = 0;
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
            p.shield_birth = None;
            p.trap_birth = None;
        }
        self.seed_arena_traps();
        self.respawn();
        self.note("Pertandingan dimulai. Giliran diacak.".into());
        self.prepare_turn();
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
                    armed: true,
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
                    armed: true,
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
    fn prepare_turn(&mut self) {
        if self.players.iter().all(|p| !p.active()) {
            self.phase = "game_over".into();
            self.deadline = 0;
            self.note("Pertandingan selesai!".into());
            return;
        }
        self.acted = false;
        self.action_count = 0;
        self.extra_count = 0;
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
        self.skip_if_frozen();
    }
    fn skip_if_frozen(&mut self) {
        // Each pending freeze skips just one available opportunity.
        while self.phase == "pre_roll"
            && self.players[self.current].active()
            && self.players[self.current].freeze > 0
        {
            let i = self.current;
            self.players[i].freeze -= 1;
            self.players[i].skipped += 1;
            self.note(format!(
                "{} kehilangan satu roll karena Freeze",
                self.players[i].profile.nickname
            ));
            if self.players[i].extra > 0 {
                self.players[i].extra -= 1;
                self.set_pre_roll();
            } else {
                self.end_turn();
                return;
            }
        }
    }
    fn end_turn(&mut self) {
        let i = self.current;
        let p = &mut self.players[i];
        p.extra = 0;
        if p.shield_birth != Some(self.turn) {
            p.shield = p.shield.saturating_sub(1)
        }
        if p.trap_birth != Some(self.turn) {
            p.trap_shield = p.trap_shield.saturating_sub(1)
        }
        self.friendly_fire = self.friendly_fire.saturating_sub(1);
        self.turn += 1;
        self.respawn();
        if self.players.iter().all(|x| !x.active()) {
            self.phase = "game_over".into();
            self.deadline = 0;
            self.pending = None;
            self.note("Pertandingan selesai!".into());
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
    fn step(&mut self, i: usize, to: u8, source: &str) {
        let old = self.players[i].position;
        if old == to {
            return;
        }
        let id = self.players[i].id.clone();
        for (pos, trap) in self.bombs.iter_mut().chain(self.freeze_traps.iter_mut()) {
            if *pos == old && trap.owner_id == id {
                trap.armed = true
            }
        }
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
        self.rankings.push(self.players[i].id.clone());
        self.note(format!(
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
        let mut seen = HashSet::new();
        for depth in 0..32 {
            if !self.players[i].active() {
                return;
            }
            let p = self.players[i].position;
            if p == 100 {
                self.win(i);
                return;
            }
            if p == 0 {
                return;
            }
            // Track changing trap durability; portal cycles are disallowed at map validation.
            let signature = (
                p,
                self.bombs.get(&p).map(|b| b.remaining_hits).unwrap_or(0),
                self.freeze_traps.get(&p).is_some(),
            );
            if !seen.insert(signature) {
                self.note("Chain dihentikan: siklus terdeteksi".into());
                return;
            }
            if depth == 0 && direct_dice && self.friendly_fire > 0 {
                let others: Vec<usize> = (0..self.players.len())
                    .filter(|&j| {
                        j != i && self.players[j].active() && self.players[j].position == p
                    })
                    .collect();
                for j in others {
                    self.step(j, 0, "Friendly Fire");
                }
            }
            if let Some(&to) = self.map.snakes.get(&p) {
                if self.players[i].shield == 0 {
                    self.players[i].snakes += 1;
                    self.step(i, to, "Ular");
                    continue;
                } else {
                    self.note(format!(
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
                    self.note(format!(
                        "Break Ladders {} memblokir tangga",
                        self.players[i].profile.nickname
                    ));
                }
            }
            if self.bombs.get(&p).is_some_and(|t| t.armed) {
                let t = self.bombs.get_mut(&p).unwrap();
                t.remaining_hits -= 1;
                if t.remaining_hits == 0 {
                    self.bombs.remove(&p);
                }
                self.players[i].traps += 1;
                if self.players[i].trap_shield == 0 {
                    self.step(i, p.saturating_sub(10), "Land Mine");
                    continue;
                } else {
                    self.note("Shield Trap memblokir Land Mine".into());
                }
            }
            if self.freeze_traps.get(&p).is_some_and(|t| t.armed) {
                self.freeze_traps.remove(&p);
                self.players[i].traps += 1;
                if self.players[i].trap_shield == 0 {
                    self.players[i].freeze = self.players[i].freeze.saturating_add(1);
                    self.note("Freeze Trap aktif".into());
                } else {
                    self.note("Shield Trap memblokir Freeze Trap".into());
                }
            }
            if self.settings.power() {
                if let Some(ix) = self.boxes.iter().position(|&x| x == p) {
                    self.boxes.remove(ix);
                    self.reward(i, "Board");
                }
            }
            return;
        }
        self.note("Chain dihentikan: batas 32".into());
    }
    fn reward(&mut self, i: usize, source: &str) {
        if !self.players[i].active() || !self.settings.power() {
            return;
        }
        let item = draw_item(self.players[i].locked).to_string();
        self.players[i].boxes += 1;
        self.note(format!(
            "{} memperoleh {} Mystery Box",
            self.players[i].profile.nickname, source
        ));
        self.queue.push_back(Reward { player: i, item })
    }
    // A completed authoritative action can contain several visual moves. Give
    // the next turn/decision its full clock after a bounded animation allowance.
    fn extend_motion_deadline(&mut self, since: u64, rolled: bool) {
        if self.deadline == 0 || self.phase == "game_over" {
            return;
        }
        let mut base_ms = if rolled { 640u64 } else { 0 };
        let mut movements = 0u64;
        for frame in self.recent_frames.iter().filter(|f| f.seq > since) {
            if let Some(m) = &frame.movement {
                movements += 1;
                base_ms += match m.source.as_str() {
                    "dice" => 205 * u64::from(m.from.abs_diff(m.to)),
                    "Ular" => 1580,
                    "Tangga" => 1000,
                    "Land Mine" => 820,
                    "Teleport" => 440,
                    "Swap" => 520,
                    _ => 540,
                };
            }
        }
        if base_ms == 0 {
            return;
        }
        let percent = match self.settings.tempo {
            Tempo::Relaxed => 175,
            Tempo::Normal => 125,
            Tempo::Fast => 90,
        };
        let settle = if self.settings.tempo == Tempo::Relaxed {
            110 * movements
        } else {
            0
        };
        // 800 ms poll allowance; long catch-up chains snap safely on clients.
        let seconds = (base_ms * percent / 100 + settle + 800)
            .div_ceil(1000)
            .min(12);
        self.deadline = self.deadline.saturating_add(seconds);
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
        self.roll_number += 1;
        self.players[i].rolls += 1;
        self.dice = Some(d);
        self.note(format!("{} roll {d}", self.players[i].profile.nickname));
        let p = self.players[i].position;
        if locked {
            if d == 1 {
                self.players[i].locked = false;
                self.move_to(i, 1, "dice")
            } else {
                self.note("Hardcore: perlu angka 1".into())
            }
        } else if reverse > 0 {
            self.move_to(i, p.saturating_sub(d), "dice")
        } else if p + d <= 100 {
            self.move_to(i, p + d, "dice")
        } else {
            self.note("Overshoot: posisi tidak berubah".into());
        }
        if self.settings.power() && self.players[i].active() {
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
        player.charm = player.charm.saturating_sub(1);
        player.heavy = player.heavy.saturating_sub(1);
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
                    });
                    self.phase = "decision".into();
                    self.deadline = now() + self.settings.tempo.decision_seconds();
                    self.version += 1;
                    return;
                }
                if self.settings.tactical_inventory && self.players[r.player].bot {
                    if ["break-ladders", "reverse-dice", "heavy-dice"].contains(&r.item.as_str()) {
                        self.note(format!(
                            "{} membuang item",
                            self.players[r.player].profile.nickname
                        ));
                    } else if r.item == "freeze" {
                        if self.players[r.player].position > 0 {
                            self.apply_item(r.player, &r.item, Some("trap"));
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
        if self.players[self.current].winner || self.players[self.current].forfeited {
            self.end_turn();
            return;
        }
        if self.resume_roll {
            self.resume_roll = false;
            if self.players[self.current].extra > 0 {
                self.players[self.current].extra -= 1;
                self.set_pre_roll();
                self.note("Double Dice: kesempatan roll ekstra".into());
                self.skip_if_frozen();
            } else {
                self.end_turn();
            }
        } else {
            self.set_pre_roll();
            self.skip_if_frozen();
        }
    }
    pub fn decide(&mut self, i: usize, choice: &str) -> Result<(), String> {
        let p = self.pending.clone().ok_or("Tidak ada keputusan pending")?;
        if p.player_id != self.players[i].id {
            return Err("Bukan keputusan milikmu".into());
        }
        if p.kind == "reward" && !["use", "keep", "discard"].contains(&choice) {
            return Err("Pilihan reward salah".into());
        }
        if p.kind == "freeze" && !["self", "trap"].contains(&choice) {
            return Err("Pilihan Freeze salah".into());
        }
        let before = self.version;
        self.pending = None;
        self.phase = "resolving".into();
        if p.kind == "freeze" {
            self.resolve_freeze(i, choice);
        } else {
            match choice {
                "keep" => {
                    if self.players[i].inventory.len() < 3 {
                        self.players[i].inventory.push(p.item.clone());
                        self.note(format!(
                            "{} menyimpan item",
                            self.players[i].profile.nickname
                        ));
                    } else {
                        self.note("Inventory penuh; item baru hilang".into());
                    }
                }
                "use" => self.apply_item(i, &p.item, None),
                _ => self.note(format!(
                    "{} membuang item",
                    self.players[i].profile.nickname
                )),
            }
        }
        if self.pending.is_none() {
            self.process_queue()
        }
        self.extend_motion_deadline(before, false);
        Ok(())
    }
    pub fn use_inventory(&mut self, i: usize, slot: usize) -> Result<(), String> {
        if !self.settings.tactical_inventory
            || !self.can_roll(i)
            || slot >= self.players[i].inventory.len()
            || self.action_count >= 16
        {
            return Err("Inventory tidak bisa digunakan saat ini".into());
        }
        let before = self.version;
        self.action_count += 1;
        let item = self.players[i].inventory.remove(slot);
        self.phase = "resolving".into();
        self.resume_roll = false;
        self.apply_item(i, &item, None);
        if self.pending.is_none() {
            self.process_queue()
        }
        self.extend_motion_deadline(before, false);
        Ok(())
    }
    pub fn clear_inventory(&mut self, i: usize) -> Result<(), String> {
        if !self.settings.tactical_inventory || !self.can_roll(i) {
            return Err("Inventory belum bisa dibersihkan".into());
        }
        self.players[i].inventory.clear();
        self.note("Inventory dibersihkan".into());
        Ok(())
    }
    fn apply_item(&mut self, i: usize, item: &str, freeze_choice: Option<&str>) {
        if !self.settings.power() || !self.players[i].active() {
            return;
        }
        self.players[i].used += 1;
        self.note(format!(
            "{} menggunakan {}",
            self.players[i].profile.nickname, item
        ));
        let p = self.players[i].position;
        match item {
            "friendly-fire" => self.friendly_fire = self.friendly_fire.max(rng(5, 16)),
            "shield" => {
                self.players[i].shield = self.players[i].shield.max(rng(1, 2));
                self.players[i].shield_birth = if self.current == i && self.acted {
                    Some(self.turn)
                } else {
                    None
                };
            }
            "shield-trap" => {
                self.players[i].trap_shield = self.players[i].trap_shield.max(rng(1, 2));
                self.players[i].trap_birth = if self.current == i && self.acted {
                    Some(self.turn)
                } else {
                    None
                };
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
                if let Some(&j) = targets.choose(&mut OsRng) {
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
                } else {
                    self.note("Swap gagal: tidak ada target sah".into())
                }
            }
            "teleport" => {
                let forward: (u8, u8) = (p.saturating_add(1), p.saturating_add(30).min(90));
                let back = (p.saturating_sub(50), p.saturating_sub(1).min(90));
                let f = p < 90 && forward.0 <= forward.1;
                let b = p > 0 && back.0 <= back.1;
                let chance = match p {
                    0..=10 => 0.9,
                    11..=20 => 0.8,
                    21..=30 => 0.7,
                    31..=40 => 0.6,
                    41..=50 => 0.5,
                    51..=60 => 0.45,
                    61..=69 => 0.35,
                    70..=79 => 0.25,
                    80..=89 => 0.15,
                    _ => 0.0,
                };
                let to = if f && (!b || OsRng.gen_bool(chance)) {
                    Some(rng(forward.0, forward.1))
                } else if b {
                    Some(rng(back.0, back.1))
                } else {
                    None
                };
                if let Some(q) = to {
                    if q > 0 {
                        self.players[i].locked = false
                    }
                    self.move_to(i, q, "Teleport")
                }
            }
            "freeze" => {
                if let Some(c) = freeze_choice {
                    self.resolve_freeze(i, c)
                } else if self.settings.tactical_inventory && !self.players[i].bot {
                    self.pending = Some(Pending {
                        player_id: self.players[i].id.clone(),
                        item: item.into(),
                        kind: "freeze".into(),
                    });
                    self.phase = "decision".into();
                    self.deadline = now() + self.settings.tempo.decision_seconds();
                    self.version += 1;
                } else {
                    self.resolve_freeze(i, "self")
                }
            }
            "break-ladders" => self.players[i].break_ladder = self.players[i].break_ladder.max(2),
            "gravity" => {
                // Each activation draws a fresh secret 0–100% upward chance,
                // then independently resolves the direction. Nothing is sampled or
                // serialized in the gift or inventory beforehand.
                let up_chance = rng(0, 100);
                let up = rng(0, 99) < up_chance;
                if self.players[i].locked {
                    self.note("Gravity: Hardcore Lock masih aktif".into());
                } else {
                    let limit = if up {
                        94u8.saturating_sub(p).min(35)
                    } else {
                        p.min(35)
                    };
                    if limit > 0 {
                        let distance = rng(1, limit);
                        let q = if up { p + distance } else { p - distance };
                        self.move_to(i, q, "Gravity");
                    } else {
                        self.note("Gravity: arah acak mencapai batas papan".into());
                    }
                }
            }
            "reverse-dice" => self.players[i].reverse = self.players[i].reverse.max(2),
            "double-dice" => {
                if self.extra_count < 8 {
                    self.players[i].extra += 1;
                    self.extra_count += 1;
                }
            }
            "land-mine" => {
                if p == 0
                    || p == 100
                    || self.map.snakes.contains_key(&p)
                    || (!self.settings.bomb_landing && self.bombs.contains_key(&p))
                {
                    self.note("Land Mine: pemasangan tidak sah".into())
                } else {
                    let hits = if self.settings.bomb_landing {
                        rng(1, self.settings.bomb_landing_limit)
                    } else {
                        1
                    };
                    self.bombs.insert(
                        p,
                        Trap {
                            owner_id: self.players[i].id.clone(),
                            armed: false,
                            remaining_hits: hits,
                            initial_hits: hits,
                        },
                    );
                    self.note(format!("Land Mine di {p}, durability {hits} (belum armed)"));
                }
            }
            "dash" => {
                if !self.players[i].locked && p < 94 {
                    let room = 94 - p;
                    let q = p + rng(3.min(room), 8.min(room));
                    self.move_to(i, q, "Dash")
                }
            }
            "anchor" => {
                self.players[i].anchor = true;
                self.players[i].anchor_birth = self.players[i].turns;
            }
            "lucky-charm" => self.players[i].charm = self.players[i].charm.max(2),
            "heavy-dice" => self.players[i].heavy = self.players[i].heavy.max(1),
            "cleanse" => {
                let p = &mut self.players[i];
                p.reverse = 0;
                p.break_ladder = 0;
                p.heavy = 0;
                p.freeze = p.freeze.saturating_sub(1);
            }
            _ => {}
        }
    }
    fn resolve_freeze(&mut self, i: usize, choice: &str) {
        if choice == "trap" {
            let p = self.players[i].position;
            if p == 0 || p == 100 || self.freeze_traps.contains_key(&p) {
                self.note("Freeze Trap: posisi tidak sah".into())
            } else {
                self.freeze_traps.insert(
                    p,
                    Trap {
                        owner_id: self.players[i].id.clone(),
                        armed: false,
                        remaining_hits: 1,
                        initial_hits: 1,
                    },
                );
                self.note(format!("Freeze Trap dipasang di {p}"));
            }
        } else {
            self.players[i].freeze = self.players[i].freeze.saturating_add(1);
        }
    }
    pub fn leave(&mut self, i: usize) {
        if self.phase == "lobby" {
            self.players.remove(i);
            if !self.players.iter().any(|p| p.id == self.host_id) {
                if let Some(p) = self.players.iter().find(|p| !p.bot) {
                    self.host_id = p.id.clone()
                }
            }
            self.note("Pemain keluar lobby".into());
        } else if self.players[i].active() {
            self.players[i].forfeited = true;
            self.forfeit_rank.push(self.players[i].id.clone());
            self.note(format!("{} forfeited", self.players[i].profile.nickname));
            if self
                .pending
                .as_ref()
                .is_some_and(|p| p.player_id == self.players[i].id)
            {
                self.pending = None;
                self.process_queue()
            } else if i == self.current && self.pending.is_none() {
                self.end_turn()
            } else if self.players.iter().all(|x| !x.active()) {
                self.phase = "game_over".into();
                self.note("Pertandingan selesai".into());
            }
        }
    }
    pub fn rematch(&mut self, i: usize) -> Result<(), String> {
        if self.players[i].id != self.host_id || self.phase != "game_over" {
            return Err("Rematch hanya host setelah selesai".into());
        }
        self.phase = "lobby".into();
        self.players.retain(|p| !p.forfeited);
        for p in &mut self.players {
            p.ready = p.bot;
            p.position = 0;
        }
        self.pending = None;
        self.deadline = 0;
        self.note("Lobby rematch siap".into());
        Ok(())
    }
    pub fn tick(&mut self, t: u64) {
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
        if self.phase == "game_over" || self.deadline == 0 || t < self.deadline {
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
                    .position(|x| helpful.contains(&x.as_str()))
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
        r.players[i].position = 90;
        r.apply_item(i, "dash", None);
        assert!(r.players[i].position <= 94);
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
        r.apply_item(i, "double-dice", None);
        assert_eq!(r.players[i].extra, 1);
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
        });
        r.phase = "resolving".into();
        r.resume_roll = false;
        r.process_queue();
        r.decide(i, "use").unwrap();
        assert!(r.players[i].shield > 0);
        assert!(r.log.iter().any(|x| x.ends_with(" menggunakan shield")));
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
        assert_eq!(Tempo::Relaxed.turn_seconds(true), 6);
        assert_eq!(Tempo::Relaxed.turn_seconds(false), 60);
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
}
