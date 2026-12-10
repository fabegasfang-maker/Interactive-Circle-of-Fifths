# Interactive Circle of Fifths · Next-Chord Predictor

วงล้อ Circle of Fifths แบบคลิกได้ ที่ช่วย **ทำนายคอร์ดถัดไป** ตอนแกะเพลงหรือแต่งเพลง

เว็บล้วน (HTML/CSS/JS) ไม่ต้อง build ไม่มี dependency — เปิด `index.html` ได้เลย

## ฟีเจอร์

- **วงล้อ 3 ชั้น** (เมเจอร์ / ไมเนอร์ / ดิมินิช) หมุนไปหาคีย์ที่เลือกอัตโนมัติ
- **ทำนายคอร์ดถัดไป**: คลิกคอร์ด → ไฮไลต์คอร์ดในคีย์ (เลขดีกรี 1 2 3 4 5 6 7° + คอร์ดยืม) พร้อม **เปอร์เซ็นต์ความน่าจะเป็น** ตามแนว **Pop / Rock / Jazz & City Pop** (Major และ Minor)
- **ฟังเสียงคอร์ดจริง** ผ่าน Web Audio API สลับได้ระหว่าง 🎸 กีตาร์โปร่ง (ผ่านแอมป์) และ 🎹 เปียโน และ **ตารางจับคอร์ดกีตาร์** (Fretboard Diagram) ของคอร์ดนั้นทันที รองรับคอร์ด 7th
- **สุ่มต่อ 4 คอร์ด** จากคอร์ดปัจจุบันตามน้ำหนักของแนวเพลง
- **Ear & Guess Trainer** (อยู่ด้านล่างของหน้า มีวงล้อและตัวเลือกของตัวเอง): เล่นคอร์ดนำ 2–3 คอร์ด แล้วกดเดา **คอร์ดจบ** บนวงล้อ มีคะแนน/สตรีค, ใบ้, เฉลย พร้อมคำอธิบาย, โหมดฝึกหูล้วน (ซ่อนชื่อคอร์ดนำ) และสุ่มคีย์

> ค่าเปอร์เซ็นต์เป็นน้ำหนักเชิงแนวโน้มที่เขียนขึ้นตามทฤษฎีและความนิยมทั่วไปของแต่ละสไตล์ ไม่ได้มาจากฐานข้อมูลเพลงจริง ปรับได้ที่ `TRANS` ใน `js/theory.js`

## โครงสร้าง

```
index.html
css/style.css
js/theory.js     ข้อมูลทฤษฎี: คอร์ดในคีย์, ตารางความน่าจะเป็น, voicing กีตาร์, โจทย์ฝึกหู
js/audio.js      Web Audio API
js/fretboard.js  วาดกล่องคอร์ด (SVG)
js/app.js        วงล้อ + UI + trainer
```

## รันในเครื่อง

```
python3 -m http.server 8000   # แล้วเปิด http://localhost:8000
```

## เผยแพร่เป็นเว็บ (GitHub Pages + GitHub Actions)

เว็บ: https://fabegasfang-maker.github.io/Interactive-Circle-of-Fifths/

- ตั้งค่า: Settings → Pages → Source: **GitHub Actions**
- workflow อยู่ที่ `.github/workflows/pages.yml` ทุกครั้งที่ push เข้า `main` จะ deploy อัตโนมัติ (สั่งเองได้ที่แท็บ Actions → Run workflow)
- ไฟล์ที่ถูกเผยแพร่: `index.html`, `css/`, `js/`
