import type { Account as AccountData } from "../data.js";
import { logout } from "../data.js";

const providerLabel: Record<string, string> = { google: "Google", github: "GitHub", dev: "akun lokal (tes)" };

export const Account = ({ account, failed, onChange }: { account: AccountData; failed: boolean; onChange: () => void }) => {
  if (account.user) {
    return (
      <section class="stack narrow">
        <h1 class="title">Halo, {account.user.name}</h1>
        <p class="soft">Koleksi, deck, dan riwayat game lu kesimpan di akun ini.</p>
        <button class="btn" onClick={() => logout().then(onChange)}>
          Keluar
        </button>
        <a class="soft" href="/privasi">Data apa yang disimpan</a>
      </section>
    );
  }
  return (
    <section class="stack narrow">
      <h1 class="title">Masuk</h1>
      <p class="soft">Cari kartu dan aturan bisa tanpa masuk. Masuk dipakai buat nyimpen koleksi, deck, dan riwayat game lu.</p>
      {failed && <p class="alert">Masuknya gagal atau dibatalin. Coba lagi.</p>}
      {account.providers.length === 0 && <p class="alert">Belum ada cara masuk yang aktif.</p>}
      {account.providers.map((provider) => (
        <a class="btn main" href={`/login/${provider}`}>
          Masuk pakai {providerLabel[provider] ?? provider}
        </a>
      ))}
      <a class="soft" href="/privasi">Data apa yang disimpan</a>
    </section>
  );
};
