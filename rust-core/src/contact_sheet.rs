use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use fast_image_resize as fr;
use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, Rgb, RgbImage};
use rayon::prelude::*;

pub struct SheetTile {
    pub label: String,
    pub thumb_path: Option<PathBuf>,
}

/// Minimal crisp 5x7 ASCII bitmap font (each char = 7 rows of 5-bit patterns).
fn glyph_5x7(ch: char) -> [u8; 7] {
    match ch {
        '0' => [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
        '1' => [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
        '2' => [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
        '3' => [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
        '4' => [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
        '5' => [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
        '6' => [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
        '7' => [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
        '8' => [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
        '9' => [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
        'A' => [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
        'B' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
        'C' => [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
        'D' => [0b11100, 0b10010, 0b10001, 0b10001, 0b10001, 0b10010, 0b11100],
        'E' => [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
        'F' => [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
        'G' => [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01110],
        'H' => [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
        'I' => [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
        'J' => [0b00111, 0b00010, 0b00010, 0b00010, 0b10010, 0b10010, 0b01100],
        'K' => [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
        'L' => [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
        'M' => [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
        'N' => [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
        'O' => [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
        'P' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
        'Q' => [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
        'R' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
        'S' => [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
        'T' => [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
        'U' => [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
        'V' => [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
        'W' => [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
        'X' => [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
        'Y' => [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
        'Z' => [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
        'a' => [0b00000, 0b00000, 0b01110, 0b00001, 0b01111, 0b10001, 0b01111],
        'b' => [0b10000, 0b10000, 0b11110, 0b10001, 0b10001, 0b10001, 0b11110],
        'c' => [0b00000, 0b00000, 0b01110, 0b10000, 0b10000, 0b10001, 0b01110],
        'd' => [0b00001, 0b00001, 0b01111, 0b10001, 0b10001, 0b10001, 0b01111],
        'e' => [0b00000, 0b00000, 0b01110, 0b10001, 0b11111, 0b10000, 0b01110],
        'f' => [0b00110, 0b01001, 0b01000, 0b11100, 0b01000, 0b01000, 0b01000],
        'g' => [0b00000, 0b01111, 0b10001, 0b01111, 0b00001, 0b10001, 0b01110],
        'h' => [0b10000, 0b10000, 0b11110, 0b10001, 0b10001, 0b10001, 0b10001],
        'i' => [0b00100, 0b00000, 0b01100, 0b00100, 0b00100, 0b00100, 0b01110],
        'j' => [0b00010, 0b00000, 0b00110, 0b00010, 0b00010, 0b10010, 0b01100],
        'k' => [0b10000, 0b10000, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010],
        'l' => [0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
        'm' => [0b00000, 0b00000, 0b11010, 0b10101, 0b10101, 0b10001, 0b10001],
        'n' => [0b00000, 0b00000, 0b11110, 0b10001, 0b10001, 0b10001, 0b10001],
        'o' => [0b00000, 0b00000, 0b01110, 0b10001, 0b10001, 0b10001, 0b01110],
        'p' => [0b00000, 0b11110, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
        'q' => [0b00000, 0b01111, 0b10001, 0b01111, 0b00001, 0b00001, 0b00001],
        'r' => [0b00000, 0b00000, 0b10110, 0b11001, 0b10000, 0b10000, 0b10000],
        's' => [0b00000, 0b00000, 0b01111, 0b10000, 0b01110, 0b00001, 0b11110],
        't' => [0b01000, 0b01000, 0b11100, 0b01000, 0b01000, 0b01001, 0b00110],
        'u' => [0b00000, 0b00000, 0b10001, 0b10001, 0b10001, 0b10011, 0b01101],
        'v' => [0b00000, 0b00000, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
        'w' => [0b00000, 0b00000, 0b10001, 0b10001, 0b10101, 0b10101, 0b01010],
        'x' => [0b00000, 0b00000, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001],
        'y' => [0b00000, 0b10001, 0b10001, 0b01111, 0b00001, 0b10001, 0b01110],
        'z' => [0b00000, 0b00000, 0b11111, 0b00010, 0b00100, 0b01000, 0b11111],
        '|' => [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
        ':' => [0b00000, 0b00100, 0b00100, 0b00000, 0b00100, 0b00100, 0b00000],
        '@' => [0b01110, 0b10001, 0b10111, 0b10101, 0b10111, 0b10000, 0b01110],
        '.' => [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b01100, 0b01100],
        '/' => [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
        '-' => [0b00000, 0b00000, 0b00000, 0b11111, 0b00000, 0b00000, 0b00000],
        '_' => [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b11111],
        '(' => [0b00010, 0b00100, 0b01000, 0b01000, 0b01000, 0b00100, 0b00010],
        ')' => [0b01000, 0b00100, 0b00010, 0b00010, 0b00010, 0b00100, 0b01000],
        ' ' => [0, 0, 0, 0, 0, 0, 0],
        _ => [0b00000, 0b01110, 0b01010, 0b01010, 0b01010, 0b01110, 0b00000],
    }
}

fn draw_text(img: &mut RgbImage, start_x: u32, start_y: u32, text: &str, scale: u32, color: Rgb<u8>) {
    let mut cx = start_x;
    let w = img.width();
    let h = img.height();
    for ch in text.chars() {
        let rows = glyph_5x7(ch);
        for (ry, row_bits) in rows.iter().enumerate() {
            for rx in 0..5u32 {
                if (row_bits >> (4 - rx)) & 1 == 1 {
                    for sy in 0..scale {
                        for sx in 0..scale {
                            let px = cx + rx * scale + sx;
                            let py = start_y + (ry as u32) * scale + sy;
                            if px < w && py < h {
                                img.put_pixel(px, py, color);
                            }
                        }
                    }
                }
            }
        }
        cx += 6 * scale;
    }
}

fn fill_rect(img: &mut RgbImage, x0: u32, y0: u32, rw: u32, rh: u32, color: Rgb<u8>) {
    let x1 = (x0 + rw).min(img.width());
    let y1 = (y0 + rh).min(img.height());
    for y in y0..y1 {
        for x in x0..x1 {
            img.put_pixel(x, y, color);
        }
    }
}

fn stroke_rect(img: &mut RgbImage, x0: u32, y0: u32, rw: u32, rh: u32, thick: u32, color: Rgb<u8>) {
    fill_rect(img, x0, y0, rw, thick, color);
    fill_rect(img, x0, y0 + rh.saturating_sub(thick), rw, thick, color);
    fill_rect(img, x0, y0, thick, rh, color);
    fill_rect(img, x0 + rw.saturating_sub(thick), y0, thick, rh, color);
}

pub fn resize_contain_rgb(src_path: &Path, max_w: u32, max_h: u32) -> Result<RgbImage> {
    let decoded = image::open(src_path)
        .with_context(|| format!("Failed to open thumbnail {}", src_path.display()))?
        .to_rgb8();
    let (sw, sh) = decoded.dimensions();
    if sw == 0 || sh == 0 {
        return Ok(RgbImage::new(max_w.max(1), max_h.max(1)));
    }
    let scale = (max_w as f64 / sw as f64).min(max_h as f64 / sh as f64);
    let dw = ((sw as f64 * scale).round() as u32).clamp(1, max_w);
    let dh = ((sh as f64 * scale).round() as u32).clamp(1, max_h);

    let src_img = fr::images::Image::from_vec_u8(sw, sh, decoded.into_raw(), fr::PixelType::U8x3)?;
    let mut dst_img = fr::images::Image::new(dw, dh, fr::PixelType::U8x3);
    let mut resizer = fr::Resizer::new();
    let opts = fr::ResizeOptions::new().resize_alg(fr::ResizeAlg::Convolution(fr::FilterType::Bilinear));
    resizer.resize(&src_img, &mut dst_img, &opts)?;
    RgbImage::from_raw(dw, dh, dst_img.into_vec())
        .context("Failed to construct resized RGB thumbnail")
}

pub fn build_contact_sheets(
    tiles: &[SheetTile],
    sheets_dir: &Path,
    root: &Path,
) -> Result<Vec<String>> {
    fs::create_dir_all(sheets_dir)?;
    for entry in fs::read_dir(sheets_dir)? {
        let p = entry?.path();
        if p.is_file() {
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if name.starts_with("sheet_") && name.ends_with(".jpg") {
                    let _ = fs::remove_file(&p);
                }
            }
        }
    }

    if tiles.is_empty() {
        return Ok(Vec::new());
    }

    const COLS: usize = 4;
    const ROWS: usize = 3;
    const PER_PAGE: usize = COLS * ROWS;
    const SHEET_W: u32 = 1920;
    const SHEET_H: u32 = 1080;
    const PAD: u32 = 16;
    const HEADER_H: u32 = 34;

    let cell_w = (SHEET_W - PAD * (COLS as u32 + 1)) / COLS as u32;
    let cell_h = (SHEET_H - PAD * (ROWS as u32 + 1)) / ROWS as u32;
    let avail_w = cell_w - 8;
    let avail_h = cell_h - HEADER_H - 8;

    // Pre-resize thumbnails in parallel with Rayon!
    let resized_thumbs: Vec<Option<RgbImage>> = tiles
        .par_iter()
        .map(|tile| {
            tile.thumb_path
                .as_ref()
                .and_then(|p| if p.exists() { resize_contain_rgb(p, avail_w, avail_h).ok() } else { None })
        })
        .collect();

    let pages: Vec<&[SheetTile]> = tiles.chunks(PER_PAGE).collect();
    let created: Vec<(usize, String)> = pages
        .par_iter()
        .enumerate()
        .map(|(page_idx, chunk)| -> Result<(usize, String)> {
            let mut canvas = RgbImage::from_pixel(SHEET_W, SHEET_H, Rgb([24, 26, 32]));
            let base_tile = page_idx * PER_PAGE;

            for (idx, tile) in chunk.iter().enumerate() {
                let r = (idx / COLS) as u32;
                let c = (idx % COLS) as u32;
                let x0 = PAD + c * (cell_w + PAD);
                let y0 = PAD + r * (cell_h + PAD);

                fill_rect(&mut canvas, x0, y0, cell_w, cell_h, Rgb([38, 42, 52]));
                stroke_rect(&mut canvas, x0, y0, cell_w, cell_h, 2, Rgb([70, 78, 95]));
                fill_rect(&mut canvas, x0, y0, cell_w, HEADER_H, Rgb([18, 22, 30]));
                draw_text(&mut canvas, x0 + 10, y0 + 10, &tile.label, 2, Rgb([248, 245, 236]));

                if let Some(thumb) = &resized_thumbs[base_tile + idx] {
                    let (tw, th) = thumb.dimensions();
                    let px = x0 + 4 + (avail_w.saturating_sub(tw)) / 2;
                    let py = y0 + HEADER_H + 4 + (avail_h.saturating_sub(th)) / 2;
                    image::imageops::overlay(&mut canvas, thumb, px as i64, py as i64);
                }
            }

            let out_path = sheets_dir.join(format!("sheet_{:02}.jpg", page_idx + 1));
            let file = File::create(&out_path)?;
            let mut bw = BufWriter::new(file);
            let mut enc = JpegEncoder::new_with_quality(&mut bw, 88);
            enc.encode(canvas.as_raw(), SHEET_W, SHEET_H, ColorType::Rgb8.into())?;

            let rel = out_path
                .strip_prefix(root)
                .unwrap_or(&out_path)
                .to_string_lossy()
                .replace('\\', "/");
            Ok((page_idx, rel))
        })
        .collect::<Result<Vec<_>>>()?;

    let mut ordered = created;
    ordered.sort_by_key(|x| x.0);
    Ok(ordered.into_iter().map(|x| x.1).collect())
}
