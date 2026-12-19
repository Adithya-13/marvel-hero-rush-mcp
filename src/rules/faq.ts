export type Faq = { ask: string; answer: string };

export const FAQ: readonly Faq[] = [
  { ask: "Gimana cara menang?", answer: "Kumpulin 9 Rush Point duluan, atau deck lawan habis duluan." },
  { ask: "Giliran gua isinya apa aja?", answer: "Ambil 2 kartu, main kartu, serang, saling bales counter, terus selesai. Pemain pertama nggak nyerang di giliran pertamanya." },
  { ask: "Boleh panggil berapa karakter?", answer: "Maksimal 3 per giliran. Pemain pertama cuma 1 di giliran pertamanya. Panggilan COUNTER dihitung terpisah." },
  { ask: "Panggil Lv4 ke atas gimana?", answer: "Masukin karakter lu ke RETREAT sampai total Lv-nya sama persis. Kartu tertutup di BASE dihitung Lv1." },
  { ask: "Kartu tertutup buat apa?", answer: "Sekali per giliran, taruh 1 kartu dari tangan tertutup ke BASE terus ambil 1 kartu. BASE muat 6 kartu." },
  { ask: "Siapa yang boleh nyerang siapa?", answer: "Lihat R. FRONT ke FRONT lawan butuh R1, FRONT ke WING lawan butuh R2. Dari WING tambah 1, dari BACK tambah 2. Urutannya FRONT, WING, baru BACK." },
  { ask: "Kalau slot lawan kosong?", answer: "Itu kelemahan. Serangan yang masuk ke slot kosong dapat 1 Rush Point." },
  { ask: "Kalau Power-nya sama?", answer: "Dua-duanya kalah dan masuk RETREAT." },
  { ask: "Kapan karakter bisa pindah BATTLE ke BASE?", answer: "Sekali per giliran, tapi nggak bisa di giliran dia baru masuk." },
  { ask: "Tangan penuh gimana?", answer: "Di akhir giliran, buang sampai sisa 9." },
];
