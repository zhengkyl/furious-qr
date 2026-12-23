use fuqr::{generate_qart, matrix::Module, qart::WeightPixel, qr_code::{Mode, Version}, QrOptions};
use std::io::{Read, Write};
// stdin: repeated [u16le text len][text][69*69 weight bytes]; stdout: 69*69 module bytes each
fn main() {
    let mut buf = Vec::new();
    std::io::stdin().read_to_end(&mut buf).unwrap();
    let mut out = std::io::BufWriter::new(std::io::stdout().lock());
    let (mut i, w) = (0, 69usize);
    while i < buf.len() {
        let n = u16::from_le_bytes([buf[i], buf[i + 1]]) as usize;
        i += 2;
        let text = std::str::from_utf8(&buf[i..i + n]).unwrap().to_string();
        i += n;
        let weights: Vec<WeightPixel> = buf[i..i + w * w].iter().map(|b| WeightPixel(*b)).collect();
        i += w * w;
        let opts = QrOptions::new().mode(Some(Mode::Byte)).min_version(Version(13)).strict_version(true).strict_ecl(true);
        let qr = generate_qart(&text, &opts, &weights).unwrap();
        for y in 0..w { for x in 0..w { out.write_all(&[qr.matrix.get(x, y).has(Module::ON) as u8]).unwrap(); } }
    }
}
