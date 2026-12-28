//! Bounded GIF/WebP validation for room chat. Uploaded media is never interpreted as HTML.
use crate::engine::Media;
use base64::{engine::general_purpose::STANDARD, Engine};

pub const MAX_MEDIA_BYTES: usize = 5_000_000;
pub const MAX_ENCODED_BYTES: usize = MAX_MEDIA_BYTES.div_ceil(3) * 4;
pub const MAX_ACTION_BODY: usize = MAX_ENCODED_BYTES + 8_192;
pub const ROOM_MEDIA_BYTES: usize = 24_000_000;
pub const SERVER_MEDIA_BYTES: usize = 128_000_000;
const MAX_DIMENSION: u32 = 2048;

pub fn media_bytes(mime: &str, encoded: &str) -> Result<Media, String> {
    if encoded.len() > MAX_ENCODED_BYTES {
        return Err("Media maksimal 5 MB".into());
    }
    let data = STANDARD
        .decode(encoded)
        .map_err(|e| format!("Base64 tidak valid: {e}"))?; // lint:allow contextual decode error
    if data.len() > MAX_MEDIA_BYTES || data.len() < 15 {
        return Err("Ukuran media tidak valid".into());
    }
    let dims = match mime {
        "image/gif" if data.starts_with(b"GIF87a") || data.starts_with(b"GIF89a") => {
            if data.last() != Some(&0x3b) {
                return Err("GIF tidak lengkap".into());
            }
            (
                u16::from_le_bytes([data[6], data[7]]) as u32,
                u16::from_le_bytes([data[8], data[9]]) as u32,
            )
        }
        "image/webp" if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP") => {
            let declared = u32::from_le_bytes([data[4], data[5], data[6], data[7]]) as usize + 8;
            if declared != data.len() || data.len() < 20 {
                return Err("WebP tidak lengkap".into());
            }
            let mut cursor = 12usize;
            while cursor < data.len() {
                if data.len() - cursor < 8 {
                    return Err("Chunk WebP tidak lengkap".into());
                }
                let length = u32::from_le_bytes([
                    data[cursor + 4],
                    data[cursor + 5],
                    data[cursor + 6],
                    data[cursor + 7],
                ]) as usize;
                cursor = cursor
                    .checked_add(8 + length + (length & 1))
                    .ok_or("Ukuran chunk WebP tidak valid")?; // lint:allow contextual bounds error
                if cursor > data.len() {
                    return Err("Chunk WebP melebihi file".into());
                }
            }
            match data.get(12..16) {
                Some(b"VP8X") if data.len() >= 30 => (
                    1 + u32::from_le_bytes([data[24], data[25], data[26], 0]),
                    1 + u32::from_le_bytes([data[27], data[28], data[29], 0]),
                ),
                Some(b"VP8 ")
                    if data.len() >= 30 && data.get(23..26) == Some(&[0x9d, 0x01, 0x2a]) =>
                {
                    (
                        u16::from_le_bytes([data[26], data[27]]) as u32 & 0x3fff,
                        u16::from_le_bytes([data[28], data[29]]) as u32 & 0x3fff,
                    )
                }
                Some(b"VP8L") if data.len() >= 25 && data[20] == 0x2f => {
                    let bits = u32::from_le_bytes([data[21], data[22], data[23], data[24]]);
                    ((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1)
                }
                _ => return Err("Header WebP tidak valid".into()), // lint:allow unknown byte tag must be rejected
            }
        }
        _ => return Err("Hanya GIF dan WebP asli; SVG/HTML ditolak".into()), // lint:allow reject all other MIME strings
    };
    if dims.0 == 0 || dims.1 == 0 || dims.0 > MAX_DIMENSION || dims.1 > MAX_DIMENSION {
        return Err("Dimensi maksimal 2048×2048".into());
    }
    Ok(Media {
        mime: mime.into(),
        data,
    })
}
#[cfg(test)]
mod media_tests {
    use super::*;
    #[test]
    fn refuses_fake_media() {
        assert!(media_bytes(
            "image/gif",
            &STANDARD.encode(b"<html><script>alert(1)</script>")
        )
        .is_err());
        assert!(media_bytes("image/svg+xml", &STANDARD.encode(b"<svg>hello</svg>")).is_err());
    }
    #[test]
    fn valid_bundled_gif() {
        assert!(media_bytes(
            "image/gif",
            &STANDARD.encode(include_bytes!("../web/emotes/gg.gif"))
        )
        .is_ok());
    }

    #[test]
    fn rejects_over_limit_and_oversized_dimensions() {
        assert!(media_bytes("image/webp", &"A".repeat(MAX_ENCODED_BYTES + 1)).is_err());
        let mut gif = include_bytes!("../web/emotes/gg.gif").to_vec();
        gif[6..8].copy_from_slice(&2049u16.to_le_bytes());
        assert!(media_bytes("image/gif", &STANDARD.encode(gif)).is_err());
        let webp = include_bytes!("../tests/sample.webp");
        assert!(media_bytes("image/webp", &STANDARD.encode(webp)).is_ok());
        let mut bad = webp.to_vec();
        bad[16..20].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(media_bytes("image/webp", &STANDARD.encode(bad)).is_err());
    }
}
