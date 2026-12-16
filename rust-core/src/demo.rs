use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;
use std::time::Instant;

use anyhow::Result;
use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, Rgb, RgbImage};

fn lerp(a: u8, b: u8, t: f32) -> u8 {
    (a as f32 + (b as f32 - a as f32) * t).round().clamp(0.0, 255.0) as u8
}

fn gradient_bg(w: u32, h: u32, top: [u8; 3], bot: [u8; 3]) -> RgbImage {
    let mut img = RgbImage::new(w, h);
    for y in 0..h {
        let t = y as f32 / (h.saturating_sub(1).max(1)) as f32;
        let col = Rgb([lerp(top[0], bot[0], t), lerp(top[1], bot[1], t), lerp(top[2], bot[2], t)]);
        for x in 0..w {
            img.put_pixel(x, y, col);
        }
    }
    img
}

fn fill_circle(img: &mut RgbImage, cx: i32, cy: i32, r: i32, col: [u8; 3]) {
    let w = img.width() as i32;
    let h = img.height() as i32;
    let r2 = r * r;
    for dy in -r..=r {
        for dx in -r..=r {
            if dx * dx + dy * dy <= r2 {
                let px = cx + dx;
                let py = cy + dy;
                if px >= 0 && px < w && py >= 0 && py < h {
                    img.put_pixel(px as u32, py as u32, Rgb(col));
                }
            }
        }
    }
}

fn fill_rect(img: &mut RgbImage, x0: i32, y0: i32, x1: i32, y1: i32, col: [u8; 3]) {
    let w = img.width() as i32;
    let h = img.height() as i32;
    for y in y0.max(0)..y1.min(h) {
        for x in x0.max(0)..x1.min(w) {
            img.put_pixel(x as u32, y as u32, Rgb(col));
        }
    }
}

fn draw_line(img: &mut RgbImage, x0: i32, y0: i32, x1: i32, y1: i32, thick: i32, col: [u8; 3]) {
    let steps = (x1 - x0).abs().max((y1 - y0).abs()).max(1);
    for i in 0..=steps {
        let t = i as f32 / steps as f32;
        let cx = (x0 as f32 + (x1 - x0) as f32 * t).round() as i32;
        let cy = (y0 as f32 + (y1 - y0) as f32 * t).round() as i32;
        fill_circle(img, cx, cy, (thick / 2).max(1), col);
    }
}

fn draw_cloud(img: &mut RgbImage, cx: i32, cy: i32, r: i32, col: [u8; 3]) {
    fill_circle(img, cx - r, cy, r, col);
    fill_circle(img, cx, cy - r / 3, (r as f32 * 1.15) as i32, col);
    fill_circle(img, cx + r, cy, r, col);
}

fn draw_person(img: &mut RgbImage, cx: i32, foot_y: i32, h: i32, col: [u8; 3], arms_up: bool) {
    let hr = (h as f32 * 0.11) as i32;
    let head_cy = foot_y - h + hr;
    fill_circle(img, cx, head_cy, hr, col);
    let top = head_cy + hr + 4;
    let bot = foot_y - (h as f32 * 0.35) as i32;
    let tw = (h as f32 * 0.14) as i32;
    fill_rect(img, cx - tw, top, cx + tw, bot, col);
    let lw = (h as f32 * 0.045).max(5.0) as i32;
    draw_line(img, cx - tw / 2, bot, cx - tw / 2 - 4, foot_y, lw, col);
    draw_line(img, cx + tw / 2, bot, cx + tw / 2 + 4, foot_y, lw, col);
    if arms_up {
        draw_line(img, cx - tw, top + 12, cx - tw * 2, top - 30, lw, col);
        draw_line(img, cx + tw, top + 12, cx + tw * 2, top - 30, lw, col);
    } else {
        draw_line(img, cx - tw, top + 12, cx - tw - 16, bot - 6, lw, col);
        draw_line(img, cx + tw, top + 12, cx + tw + 16, bot - 6, lw, col);
    }
}

fn save_jpg(img: &RgbImage, path: &Path) -> Result<()> {
    let f = File::create(path)?;
    let mut bw = BufWriter::new(f);
    let mut enc = JpegEncoder::new_with_quality(&mut bw, 92);
    enc.encode(img.as_raw(), img.width(), img.height(), ColorType::Rgb8.into())?;
    Ok(())
}

fn write_demo_wav(path: &Path) -> Result<()> {
    const SR: u32 = 22050;
    const DURATION_SEC: f64 = 18.0;
    const BPM: f64 = 100.0;
    let total_samples = (DURATION_SEC * SR as f64) as usize;
    let beat_sec = 60.0 / BPM;

    let chords = [
        [174.61, 220.00, 261.63, 329.63],
        [196.00, 246.94, 293.66, 329.63],
        [164.81, 196.00, 246.94, 293.66],
        [220.00, 261.63, 329.63, 392.00],
    ];
    let melody = [523.25, 587.33, 659.25, 587.33, 493.88, 523.25, 659.25, 783.99];

    let data_bytes = (total_samples * 4) as u32;
    let mut bw = BufWriter::new(File::create(path)?);
    bw.write_all(b"RIFF")?;
    bw.write_all(&(36 + data_bytes).to_le_bytes())?;
    bw.write_all(b"WAVE")?;
    bw.write_all(b"fmt ")?;
    bw.write_all(&16u32.to_le_bytes())?;
    bw.write_all(&1u16.to_le_bytes())?; // PCM
    bw.write_all(&2u16.to_le_bytes())?; // stereo
    bw.write_all(&SR.to_le_bytes())?;
    bw.write_all(&(SR * 4).to_le_bytes())?;
    bw.write_all(&4u16.to_le_bytes())?;
    bw.write_all(&16u16.to_le_bytes())?;
    bw.write_all(b"data")?;
    bw.write_all(&data_bytes.to_le_bytes())?;

    let two_pi = std::f64::consts::PI * 2.0;
    for i in 0..total_samples {
        let t = i as f64 / SR as f64;
        let beat_idx = (t / beat_sec) as usize;
        let beat_pos = (t % beat_sec) / beat_sec;
        let chord = chords[(beat_idx / 4) % chords.len()];
        let pad: f64 = chord.iter().map(|&f| (two_pi * f * t).sin()).sum::<f64>() * 0.11;
        let mel_f = melody[beat_idx % melody.len()];
        let mel = (two_pi * mel_f * t).sin() * (-beat_pos * 4.5).exp() * 0.16;
        let kick = if beat_idx % 2 == 0 && beat_pos < 0.2 {
            let kf = 90.0 - 50.0 * (beat_pos / 0.2);
            (two_pi * kf * t).sin() * (-beat_pos * 24.0).exp() * 0.22
        } else {
            0.0
        };
        let env = if t < 1.0 {
            t
        } else if t > DURATION_SEC - 1.5 {
            ((DURATION_SEC - t) / 1.5).max(0.0)
        } else {
            1.0
        };
        let l = ((pad + mel * 0.9 + kick) * env).clamp(-0.95, 0.95);
        let r = ((pad + mel * 1.1 + kick) * env).clamp(-0.95, 0.95);
        bw.write_all(&((l * 32767.0) as i16).to_le_bytes())?;
        bw.write_all(&((r * 32767.0) as i16).to_le_bytes())?;
    }
    bw.flush()?;
    Ok(())
}

pub fn run_demo_assets(root: &Path) -> Result<()> {
    let t0 = Instant::now();
    let media_dir = root.join("input/media");
    let bgm_dir = root.join("input/bgm");
    fs::create_dir_all(&media_dir)?;
    fs::create_dir_all(&bgm_dir)?;

    for dir in [&media_dir, &bgm_dir] {
        for entry in fs::read_dir(dir)? {
            let p = entry?.path();
            if p.is_file() && p.file_name().and_then(|n| n.to_str()) != Some(".gitkeep") {
                anyhow::bail!("현재 프로젝트에 원본이 있어 보호했습니다. 데모는 새 빈 프로젝트에서 실행하세요.");
            }
        }
    }

    // 1. Morning sky
    let mut i1 = gradient_bg(1600, 900, [92, 165, 232], [226, 241, 252]);
    draw_line(&mut i1, 120, 820, 1480, 40, 8, [255, 255, 255]);
    draw_line(&mut i1, 0, 460, 1600, 120, 4, [248, 252, 255]);
    draw_cloud(&mut i1, 340, 260, 72, [250, 252, 255]);
    draw_cloud(&mut i1, 1180, 340, 62, [245, 249, 255]);
    fill_rect(&mut i1, 0, 770, 1600, 900, [38, 52, 82]);
    for (idx, px) in [380, 470, 560, 650].iter().enumerate() {
        draw_person(&mut i1, *px, 790, 220 + ((idx % 2) as i32) * 18, [26, 34, 56], false);
    }
    save_jpg(&i1, &media_dir.join("01_morning_sky.jpg"))?;

    // 2. Bus departure
    let mut i2 = gradient_bg(1600, 900, [132, 206, 245], [255, 234, 188]);
    fill_circle(&mut i2, 1290, 200, 90, [255, 238, 168]);
    fill_rect(&mut i2, 0, 580, 1600, 720, [54, 152, 204]);
    fill_rect(&mut i2, 0, 700, 1600, 900, [104, 156, 88]);
    fill_rect(&mut i2, 540, 490, 980, 690, [248, 246, 238]);
    for wx in [590, 700, 810] {
        fill_rect(&mut i2, wx, 525, wx + 80, 595, [158, 214, 246]);
    }
    fill_circle(&mut i2, 630, 695, 30, [42, 46, 56]);
    fill_circle(&mut i2, 890, 695, 30, [42, 46, 56]);
    save_jpg(&i2, &media_dir.join("02_bus_departure.jpg"))?;

    // 3. Smile portrait
    let mut i3 = gradient_bg(1600, 900, [246, 214, 132], [218, 232, 164]);
    fill_circle(&mut i3, 800, 390, 180, [255, 224, 198]);
    fill_rect(&mut i3, 570, 560, 1030, 900, [238, 128, 136]);
    fill_circle(&mut i3, 742, 365, 20, [48, 36, 36]);
    fill_circle(&mut i3, 858, 365, 20, [48, 36, 36]);
    draw_line(&mut i3, 755, 445, 845, 445, 6, [180, 80, 80]);
    save_jpg(&i3, &media_dir.join("03_smile_left.jpg"))?;

    // 4. Vertical 9:16 beach photo
    let mut i4 = gradient_bg(900, 1600, [56, 148, 232], [186, 235, 252]);
    draw_cloud(&mut i4, 260, 320, 68, [255, 255, 255]);
    draw_cloud(&mut i4, 650, 480, 58, [250, 252, 255]);
    fill_rect(&mut i4, 0, 1180, 900, 1340, [26, 132, 198]);
    fill_rect(&mut i4, 0, 1340, 900, 1600, [246, 228, 186]);
    draw_person(&mut i4, 340, 1210, 340, [42, 62, 98], true);
    draw_person(&mut i4, 560, 1190, 340, [42, 62, 98], true);
    save_jpg(&i4, &media_dir.join("04_beach_vertical.jpg"))?;

    // 5. Starry night
    let mut i5 = gradient_bg(1600, 900, [12, 24, 58], [28, 66, 128]);
    for i in 0..45 {
        let sx = ((i * 197 + 70) % 1560) as i32;
        let sy = ((i * 113 + 30) % 480) as i32;
        fill_circle(&mut i5, sx, sy, 2 + (i % 3) as i32, [235, 244, 255]);
    }
    fill_rect(&mut i5, 0, 650, 1600, 900, [18, 34, 64]);
    fill_circle(&mut i5, 800, 590, 32, [255, 212, 112]);
    draw_person(&mut i5, 710, 810, 210, [10, 18, 38], false);
    draw_person(&mut i5, 890, 810, 200, [10, 18, 38], false);
    save_jpg(&i5, &media_dir.join("05_starry_night.jpg"))?;

    // 6. Day 2 Chapel
    let mut i6 = gradient_bg(1600, 900, [138, 198, 246], [252, 244, 218]);
    fill_rect(&mut i6, 0, 620, 1600, 900, [122, 174, 108]);
    fill_rect(&mut i6, 660, 410, 940, 640, [250, 246, 236]);
    fill_rect(&mut i6, 640, 350, 960, 410, [214, 108, 86]);
    draw_line(&mut i6, 800, 220, 800, 330, 8, [255, 246, 214]);
    draw_line(&mut i6, 770, 258, 830, 258, 8, [255, 246, 214]);
    save_jpg(&i6, &media_dir.join("06_day2_chapel.jpg"))?;

    // 7. Day 2 Sunset fellowship
    let mut i7 = gradient_bg(1600, 900, [242, 134, 96], [255, 218, 132]);
    fill_circle(&mut i7, 800, 440, 120, [255, 244, 192]);
    fill_rect(&mut i7, 0, 650, 1600, 900, [64, 46, 54]);
    for (idx, px) in [560, 720, 880, 1040].iter().enumerate() {
        draw_person(&mut i7, *px, 720, 210 + ((idx % 2) as i32) * 20, [42, 28, 36], false);
    }
    save_jpg(&i7, &media_dir.join("07_sunset_fellowship.jpg"))?;

    // 8. Group farewell
    let mut i8 = gradient_bg(1600, 900, [176, 216, 248], [255, 236, 212]);
    fill_rect(&mut i8, 0, 670, 1600, 900, [224, 214, 194]);
    let cols = [[56, 88, 152], [218, 96, 92], [76, 138, 114], [214, 148, 64], [72, 86, 132]];
    for (idx, px) in [520, 660, 800, 940, 1080].iter().enumerate() {
        draw_person(&mut i8, *px, 720, 260, cols[idx], idx == 1 || idx == 3);
    }
    save_jpg(&i8, &media_dir.join("08_group_farewell.jpg"))?;

    write_demo_wav(&bgm_dir.join("demo_afterschool.wav"))?;
    println!(
        "[OK] Generated 8 demo images + 18s 100BPM WAV BGM in {:.1}ms",
        t0.elapsed().as_secs_f64() * 1000.0
    );
    Ok(())
}
