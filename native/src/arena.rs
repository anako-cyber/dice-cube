//! Server-authoritative difficulty and bounded, finishable arena layouts.
use crate::engine::{maps, random_token, Map};
use rand::{rngs::OsRng, seq::SliceRandom};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Difficulty {
    Easy,
    #[default]
    Medium,
    Hard,
    VeryHard,
    Extreme,
}
impl Difficulty {
    pub const ALL: [Self; 5] = [
        Self::Easy,
        Self::Medium,
        Self::Hard,
        Self::VeryHard,
        Self::Extreme,
    ];
    pub const fn multiplier(self) -> usize {
        match self {
            Self::Easy => 1,
            Self::Medium => 2,
            Self::Hard => 3,
            Self::VeryHard => 4,
            Self::Extreme => 5,
        }
    }
    pub const fn key(self) -> &'static str {
        match self {
            Self::Easy => "easy",
            Self::Medium => "medium",
            Self::Hard => "hard",
            Self::VeryHard => "very_hard",
            Self::Extreme => "extreme",
        }
    }
    pub const fn snakes(self) -> usize {
        3 * self.multiplier()
    }
    pub const fn mines(self) -> usize {
        2 * self.multiplier()
    }
    pub const fn freezes(self) -> usize {
        self.multiplier()
    }
}
#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct ArenaRequest {
    pub difficulty: Difficulty,
    pub theme_id: Option<String>,
}

fn board_col(p: u8) -> u8 {
    let row = (p - 1) / 10;
    let col = (p - 1) % 10;
    if row % 2 == 0 {
        col
    } else {
        9 - col
    }
}
pub(crate) fn readable_portal(a: u8, b: u8, max_horizontal: u8) -> bool {
    (a - 1) / 10 != (b - 1) / 10 && board_col(a).abs_diff(board_col(b)) <= max_horizontal
}

// Unique triggers AND endpoints keep random layouts readable and prevent portal chains.
pub fn random_arena(request: &ArenaRequest) -> Result<Map, String> {
    let catalog = maps();
    let theme = match &request.theme_id {
        Some(id) => catalog
            .iter()
            .find(|m| &m.id == id)
            .ok_or("Tema arena tidak dikenal")?, // lint:allow contextual lookup
        None => catalog.choose(&mut OsRng).ok_or("Katalog map kosong")?, // lint:allow contextual lookup
    };
    let level = request.difficulty;
    for _ in 0..96 {
        let mut used = HashSet::new();
        let mut ladders = BTreeMap::new();
        let mut snakes = BTreeMap::new();
        for _ in 0..8 {
            let pairs: Vec<(u8, u8)> = (2u8..=88)
                .filter(|a| !used.contains(a))
                .flat_map(|a| ((a + 6)..=a.saturating_add(34).min(99)).map(move |b| (a, b)))
                .filter(|(a, b)| !used.contains(b) && readable_portal(*a, *b, 3))
                .collect();
            if let Some(&(a, b)) = pairs.choose(&mut OsRng) {
                ladders.insert(a, b);
                used.extend([a, b]);
            }
        }
        for _ in 0..level.snakes() {
            let pairs: Vec<(u8, u8)> = (12u8..=99)
                .filter(|a| !used.contains(a))
                .flat_map(|a| (a.saturating_sub(42).max(1)..=a - 5).map(move |b| (a, b)))
                .filter(|(a, b)| !used.contains(b) && readable_portal(*a, *b, 5))
                .collect();
            if let Some(&(a, b)) = pairs.choose(&mut OsRng) {
                snakes.insert(a, b);
                used.extend([a, b]);
            }
        }
        if ladders.len() != 8 || snakes.len() != level.snakes() {
            continue;
        }
        let mut cells: Vec<u8> = (2..=98).filter(|p| !used.contains(p)).collect();
        cells.shuffle(&mut OsRng);
        let mines = level.mines();
        let freezes = level.freezes();
        if cells.len() < mines + freezes {
            continue;
        }
        let map = Map {
            id: format!("random-{}-{}", theme.id, &random_token()[..12]),
            name: format!("Random · {}", theme.name),
            difficulty: level.key().into(),
            theme: theme.theme.clone(),
            palette: theme.palette.clone(),
            ladders,
            snakes,
            starting_mines: cells[..mines].to_vec(),
            starting_freeze_traps: cells[mines..mines + freezes].to_vec(),
        };
        if map.validate().is_ok() {
            return Ok(map);
        }
    }
    Err("Belum menemukan layout yang valid; klik acak lagi".into())
}

// Custom maps may still be unusual, but a race must not collapse into a
// predetermined finish order. The structural validator has already
// established valid, acyclic portals. Use the same exact-finish and
// portal rules as a regular Classic roll; do not sample random dice.
fn validate_custom_pacing(map: &Map) -> Result<(), String> {
    const MAX_LADDER_ADVANCE: u8 = 40;
    if let Some((&a, &b)) = map.ladders.iter().find(|&(&a, &b)| b - a > MAX_LADDER_ADVANCE) {
        return Err(format!("Tangga {a}>{b} terlalu panjang; maksimal {MAX_LADDER_ADVANCE} petak."));
    }
    let mut resolved = [0u8; 101];
    for start in 0..=100u8 {
        let mut p = start;
        while let Some(&next) = map.ladders.get(&p).or_else(|| map.snakes.get(&p)) {
            p = next;
        }
        resolved[start as usize] = p;
    }
    let mut reachable = HashSet::from([0u8]);
    for roll in 1..=2 {
        let mut next = HashSet::new();
        for p in reachable {
            for die in 1..=6 {
                let destination = if p + die <= 100 {
                    resolved[(p + die) as usize]
                } else {
                    p
                };
                if destination == 100 {
                    return Err(format!("Layout dapat mencapai FINISH hanya dalam {roll} roll. Harus perlu minimal 3 roll, termasuk rantai ular/tangga."));
                }
                next.insert(destination);
            }
        }
        reachable = next;
    }

    // Bounded probability propagation over all 101 positions. A shortest
    // path alone cannot distinguish a lucky shortcut from a forced funnel:
    // different die faces can converge through several portal chains.
    // Independent Classic racers with finish-time distribution F have
    // P(tie) = sum F(t)^2; in a two-player join-order race the first
    // player wins all such ties. Reject severe finish-time concentration
    // and overwhelmingly fast maps, while preserving rare shortcuts,
    // shared portal endpoints, and ordinary short or difficult layouts.
    const ANALYSIS_ROLLS: usize = 256;
    const FAST_ROLLS: usize = 5;
    const MAX_FAST_FINISH: f64 = 0.50;
    const MAX_TIE_MASS: f64 = 0.25;
    const EPSILON: f64 = 1e-10;
    let mut transitions = [[0usize; 6]; 100];
    for p in 0..100 {
        for d in 1..=6 {
            transitions[p][d - 1] = if p + d <= 100 {
                resolved[p + d] as usize
            } else {
                p
            };
        }
    }
    let mut live = [0.0f64; 100];
    live[0] = 1.0;
    let mut fast_finish = 0.0;
    let mut tie_mass = 0.0;
    for roll in 1..=ANALYSIS_ROLLS {
        let mut next = [0.0f64; 100];
        let mut finished = 0.0;
        for (p, mass) in live.iter().copied().enumerate() {
            if mass == 0.0 { continue; }
            let face_mass = mass / 6.0;
            for &q in &transitions[p] {
                if q == 100 { finished += face_mass; }
                else { next[q] += face_mass; }
            }
        }
        if roll <= FAST_ROLLS {
            fast_finish += finished;
            if fast_finish > MAX_FAST_FINISH + EPSILON {
                return Err("Jalur map terlalu mengarah ke kemenangan cepat. Buat lebih banyak variasi jalur ular dan tangga.".into());
            }
        }
        tie_mass += finished * finished;
        if tie_mass > MAX_TIE_MASS + EPSILON {
            return Err("Jalur map terlalu terkunci: pemain terlalu sering finis pada jumlah roll yang sama. Buat jalur yang lebih bervariasi.".into());
        }
        if next.iter().sum::<f64>() < EPSILON { break; }
        live = next;
    }
    Ok(())
}

// Map Lab has a free manual mode and five exact-count templates. Never accept
// client-supplied hazard coordinates; derive them from validated geometry.
pub fn prepare_custom_map(map: &mut Map) -> Result<(), String> {
    map.starting_mines.clear();
    map.starting_freeze_traps.clear();
    let level = Difficulty::ALL
        .into_iter()
        .find(|d| map.difficulty == format!("custom-{}", d.key()));
    map.difficulty = level
        .map(|d| format!("custom-{}", d.key()))
        .unwrap_or_else(|| "custom".into());
    map.validate()
        .map_err(|e| format!("Map tidak valid: {e}"))?;
    validate_custom_pacing(map)?; // lint:allow contextual validation
    if let Some(level) = level {
        if map.snakes.len() != level.snakes() {
            return Err(format!(
                "Level {} membutuhkan tepat {} ular. Gunakan template atau mode Manual.",
                level.key(),
                level.snakes()
            ));
        }
        let used: HashSet<u8> = map
            .ladders
            .iter()
            .chain(map.snakes.iter())
            .flat_map(|(&a, &b)| [a, b])
            .collect();
        let mut cells: Vec<u8> = (2..=98).filter(|p| !used.contains(p)).collect();
        if cells.len() < level.mines() + level.freezes() {
            return Err("Tidak cukup petak bebas untuk jebakan level ini".into());
        }
        // Stable layout fingerprint, independent of generated ID/name and input trap lists.
        let mut seed = 0xcbf29ce484222325u64;
        for (tag, portals) in [(1u8, &map.ladders), (2u8, &map.snakes)] {
            for (&a, &b) in portals {
                for n in [tag, a, b] {
                    seed = (seed ^ u64::from(n)).wrapping_mul(0x100000001b3);
                }
            }
        }
        cells.sort_by_key(|p| {
            let mut x = seed ^ u64::from(*p).wrapping_mul(0x9e3779b97f4a7c15);
            x = (x ^ (x >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
            x = (x ^ (x >> 27)).wrapping_mul(0x94d049bb133111eb);
            x ^ (x >> 31)
        });
        map.starting_mines = cells[..level.mines()].to_vec();
        map.starting_freeze_traps = cells[level.mines()..level.mines() + level.freezes()].to_vec();
    }
    map.validate()
        .map_err(|e| format!("Jebakan arena tidak valid: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn custom_pacing_rejects_lucky_and_chained_shortcuts() {
        let mut m = maps()[0].clone();
        m.ladders.clear();
        m.snakes.clear();
        // Direct single lucky start roll.
        m.ladders.insert(6, 100);
        assert!(prepare_custom_map(&mut m).unwrap_err().contains("maksimal 40"));
        // Chain of individually legal advances reaching FINISH in one roll.
        m.ladders = [(6, 38), (38, 72), (72, 100)].into();
        assert!(prepare_custom_map(&mut m).unwrap_err().contains("1 roll"));
        // A possible two-roll shortcut, not necessarily every outcome.
        m.ladders = [(6, 40), (46, 77), (77, 100)].into();
        assert!(prepare_custom_map(&mut m).unwrap_err().contains("2 roll"));
        // Snakes between ladders must also resolve, not bypass the guard.
        m.ladders = [(6, 40), (30, 67), (67, 100)].into();
        m.snakes = [(40, 30)].into();
        assert!(prepare_custom_map(&mut m).unwrap_err().contains("1 roll"));
        // Late-game ladder to finish and legal shorter pacing remain allowed.
        m.ladders = [(6, 36), (42, 70), (76, 100)].into();
        m.snakes.clear();
        prepare_custom_map(&mut m).unwrap();
        // Empty manual map is valid.
        m.ladders.clear();
        prepare_custom_map(&mut m).unwrap();
        for mut standard in maps() {
            prepare_custom_map(&mut standard).unwrap();
        }
    }
    #[test]
    fn custom_pacing_rejects_forced_and_highly_concentrated_races() {
        let mut m = maps()[0].clone();
        m.snakes.clear();
        m.ladders.clear();
        // Reported exploit: all 216 three-roll sequences finish together.
        for (start, end) in [(0, 41), (41, 82), (82, 100)] {
            for d in 1..=6 { m.ladders.insert(start + d, end); }
        }
        assert!(prepare_custom_map(&mut m).unwrap_err().contains("kemenangan cepat"));
        // A near-funnel rather than a perfectly forced map; keep one
        // escape face at every stage. Most players still finish in 3 rolls.
        m.ladders.clear();
        for (start, end) in [(0, 30), (30, 60), (60, 100)] {
            for d in 1..=5 { m.ladders.insert(start + d, end); }
        }
        assert!(prepare_custom_map(&mut m).unwrap_err().contains("kemenangan cepat"));
        // A fairer quick layout uses the same shared endpoints but
        // allows enough genuinely different outcomes. Do not ban the
        // editor's shared endpoints or rare three-roll finishes outright.
        m.ladders.retain(|&a, _| ![5, 35, 65].contains(&a));
        prepare_custom_map(&mut m).unwrap();
        // Six-roll funnel uses both portal types and fits all structural
        // limits; it never finishes in the first five rolls, so only the
        // finish-time concentration check catches it.
        m.ladders.clear();
        for (start, end) in [(0, 40), (40, 81), (60, 100)] {
            for d in 1..=6 { m.ladders.insert(start + d, end); }
        }
        for (start, end) in [(81, 74), (74, 67), (67, 60)] {
            for d in 1..=6 { m.snakes.insert(start + d, end); }
        }
        assert!(prepare_custom_map(&mut m).unwrap_err().contains("terlalu terkunci"));
        // A deterministic final stretch alone is not grounds to reject
        // an otherwise varied race.
        m.snakes.clear();
        m.ladders = (81..=86).map(|a| (a, 100)).collect();
        prepare_custom_map(&mut m).unwrap();
    }
    #[test]
    fn all_levels_are_exact_and_varied() {
        let mut signatures = HashSet::new();
        for difficulty in Difficulty::ALL {
            for _ in 0..40 {
                let m = random_arena(&ArenaRequest {
                    difficulty,
                    theme_id: None,
                })
                .expect("valid arena");
                m.validate().unwrap();
                assert_eq!(m.snakes.len(), difficulty.snakes());
                assert_eq!(m.ladders.len(), 8);
                assert_eq!(m.starting_mines.len(), difficulty.mines());
                assert_eq!(m.starting_freeze_traps.len(), difficulty.freezes());
                assert!(m.ladders.iter().all(|(&a, &b)| readable_portal(a, b, 3)));
                assert!(m.snakes.iter().all(|(&a, &b)| readable_portal(a, b, 5)));
                assert!(signatures.insert(format!(
                    "{:?}:{:?}:{:?}:{:?}",
                    m.ladders, m.snakes, m.starting_mines, m.starting_freeze_traps
                )));
            }
        }
    }
    #[test]
    fn custom_level_ignores_forged_hazards_and_is_repeatable() {
        let mut m = random_arena(&ArenaRequest {
            difficulty: Difficulty::Extreme,
            theme_id: Some("frozen-peaks".into()),
        })
        .unwrap();
        m.difficulty = "custom-extreme".into();
        m.starting_mines = vec![100, 100];
        prepare_custom_map(&mut m).unwrap();
        let expected = m.starting_mines.clone();
        assert_eq!(expected.len(), 10);
        assert_eq!(m.starting_freeze_traps.len(), 5);
        m.starting_mines = vec![1];
        m.name = "Saved custom".into();
        prepare_custom_map(&mut m).unwrap();
        assert_eq!(m.starting_mines, expected);
        m.difficulty = "custom-easy".into();
        assert!(prepare_custom_map(&mut m).is_err());
        m.difficulty = "custom".into();
        prepare_custom_map(&mut m).unwrap();
        assert!(m.starting_mines.is_empty());
    }
}
