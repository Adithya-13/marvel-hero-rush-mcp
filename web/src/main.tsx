import { render } from "preact";
import { useState } from "preact/hooks";
import { otherVersions, searchCards, type CardFilter } from "../../src/catalog/search.js";
import { loadAccount, loadCatalog, loadRules } from "./data.js";
import { useLoaded, useRoute, type Loaded } from "./hooks.js";
import { resumeInvite } from "./play/invites.js";
import { Account } from "./pages/Account.js";
import { CardSheet } from "./pages/CardSheet.js";
import { Cards } from "./pages/Cards.js";
import { Collection } from "./pages/Collection.js";
import { Decks } from "./pages/Decks.js";
import { GameReplay } from "./pages/GameReplay.js";
import { Invite } from "./pages/Invite.js";
import { Matches } from "./pages/Matches.js";
import { Play } from "./pages/Play.js";
import { PlayTable } from "./pages/PlayTable.js";
import { PlayTabs } from "./pages/PlayTabs.js";
import { Room } from "./pages/Room.js";
import { Simulation } from "./pages/Simulation.js";
import { SharedDeck } from "./pages/SharedDeck.js";
import { Rules } from "./pages/Rules.js";

const pages = [
  { id: "kartu", label: "Kartu" },
  { id: "koleksi", label: "Koleksi" },
  { id: "deck", label: "Deck" },
  { id: "main", label: "Main" },
  { id: "aturan", label: "Aturan" },
  { id: "akun", label: "Akun" },
] as const;
const nested: Record<string, string> = { "deck-bagi": "deck", catatan: "main", simulasi: "main", temen: "main", ruang: "main" };

const Waiting = <T,>({ of, retry, children }: { of: Loaded<T>; retry: () => void; children: (value: T) => preact.ComponentChildren }) => {
  if (of.state === "loading") return <p class="empty">Bentar, lagi dimuat.</p>;
  if (of.state === "failed") {
    return (
      <div class="stack narrow">
        <p class="alert">Gagal memuat. Cek koneksi lu.</p>
        <button class="btn" onClick={retry}>
          Coba lagi
        </button>
      </div>
    );
  }
  return <>{children(of.value)}</>;
};

const App = () => {
  const route = useRoute();
  const [catalog, retryCatalog] = useLoaded(loadCatalog);
  const [rules, retryRules] = useLoaded(loadRules);
  const [account, reloadAccount] = useLoaded(loadAccount);
  const [filter, setFilter] = useState<CardFilter>({});
  const page = Object.hasOwn(nested, route.page) || pages.some(({ id }) => id === route.page) ? route.page : "kartu";
  const opened = catalog.state === "ready" && (page === "kartu" || page === "koleksi") && route.id ? catalog.value.byNumber.get(route.id) : undefined;
  const [inRoom, setInRoom] = useState(false);
  const atTable = (page === "main" && route.id !== null) || (page === "ruang" && inRoom);
  const list = opened && catalog.state === "ready" ? (page === "kartu" ? searchCards(catalog.value.cards, filter) : catalog.value.cards) : [];
  const spot = opened ? list.indexOf(opened) : -1;
  const openCard = (cardNo: string): void => location.replace(`#/${page}/${encodeURIComponent(cardNo)}`);
  return (
    <>
      <header class={atTable ? "slim" : undefined}>
        <a class="brand" href="#/kartu" aria-label="Hero Rush, ke daftar kartu">
          Hero <b>Rush</b>
        </a>
        <nav class="tabs" aria-label="Halaman">
          {pages.map(({ id, label }) => (
            <a href={`#/${id}`} aria-current={id === (nested[page] ?? page) ? "page" : undefined}>
              {id === "akun" && account.state === "ready" && account.value.user ? account.value.user.name.split(" ")[0] : label}
            </a>
          ))}
        </nav>
      </header>
      <main class={atTable ? "wide" : undefined}>
        {page === "kartu" && (
          <Waiting of={catalog} retry={retryCatalog}>
            {(value) => <Cards catalog={value} filter={filter} onFilter={setFilter} />}
          </Waiting>
        )}
        {page === "koleksi" && (
          <Waiting of={account} retry={reloadAccount}>
            {(who) =>
              who.user ? (
                <Waiting of={catalog} retry={retryCatalog}>
                  {(value) => <Collection catalog={value} />}
                </Waiting>
              ) : (
                <div class="stack narrow">
                  <h1 class="title">Koleksi lu</h1>
                  <p class="soft">Catat kartu yang lu punya, biar pas bikin deck kelihatan mana yang kurang. Masuk dulu buat mulai.</p>
                  <a class="btn main" href="#/akun">
                    Masuk
                  </a>
                </div>
              )
            }
          </Waiting>
        )}
        {page === "deck" && (
          <Waiting of={account} retry={reloadAccount}>
            {(who) =>
              who.user ? (
                <Waiting of={catalog} retry={retryCatalog}>
                  {(value) => <Decks catalog={value} deckName={route.id} />}
                </Waiting>
              ) : (
                <div class="stack narrow">
                  <h1 class="title">Deck lu</h1>
                  <p class="soft">Susun deck, cek sah atau belum, terus latihan tangan awal. Masuk dulu buat mulai.</p>
                  <a class="btn main" href="#/akun">
                    Masuk
                  </a>
                </div>
              )
            }
          </Waiting>
        )}
        {page === "main" && (
          <Waiting of={account} retry={reloadAccount}>
            {(who) => (
              <Waiting of={catalog} retry={retryCatalog}>
                {(value) =>
                  route.id === null ? (
                    <Play catalog={value} signedIn={who.user !== null} />
                  ) : route.id === "game" ? (
                    <PlayTable catalog={value} signedIn={who.user !== null} />
                  ) : (
                    <GameReplay catalog={value} id={route.id} />
                  )
                }
              </Waiting>
            )}
          </Waiting>
        )}
        {page === "simulasi" && (
          <Waiting of={account} retry={reloadAccount}>
            {(who) => (
              <Waiting of={catalog} retry={retryCatalog}>
                {(value) => <Simulation catalog={value} signedIn={who.user !== null} />}
              </Waiting>
            )}
          </Waiting>
        )}
        {(page === "temen" || page === "ruang") && (
          <Waiting of={account} retry={reloadAccount}>
            {(who) => (
              <Waiting of={catalog} retry={retryCatalog}>
                {(value) =>
                  page === "ruang" && route.id !== null ? (
                    <Room key={route.id} catalog={value} code={route.id} onTable={setInRoom} />
                  ) : (
                    <Invite catalog={value} signedIn={who.user !== null} />
                  )
                }
              </Waiting>
            )}
          </Waiting>
        )}
        {page === "catatan" && (
          <Waiting of={account} retry={reloadAccount}>
            {(who) =>
              who.user ? (
                <Matches />
              ) : (
                <div class="stack narrow">
                  <PlayTabs current="catatan" />
                  <h1 class="title">Catatan match</h1>
                  <p class="soft">Catat hasil main lu sama orang, biar kelihatan deck mana yang jalan. Masuk dulu buat mulai.</p>
                  <a class="btn main" href="#/akun">
                    Masuk
                  </a>
                </div>
              )
            }
          </Waiting>
        )}
        {page === "deck-bagi" && (
          <Waiting of={catalog} retry={retryCatalog}>
            {(value) => <SharedDeck catalog={value} code={route.id} signedIn={account.state === "ready" && account.value.user !== null} />}
          </Waiting>
        )}
        {page === "aturan" && (
          <Waiting of={rules} retry={retryRules}>
            {(value) => <Rules rules={value} />}
          </Waiting>
        )}
        {page === "akun" && (
          <Waiting of={account} retry={reloadAccount}>
            {(value) => <Account account={value} failed={route.failed} onChange={reloadAccount} />}
          </Waiting>
        )}
      </main>
      {opened && (
        <CardSheet key={opened.cardNo} card={opened}
          onClose={() => (location.hash = `#/${page}`)}
          browse={{
            before: spot > 0 ? list[spot - 1] : undefined,
            after: spot >= 0 ? list[spot + 1] : undefined,
            versions: catalog.state === "ready" ? otherVersions(catalog.value.cards, opened) : [],
            open: (next) => openCard(next.cardNo),
          }}
        />
      )}
    </>
  );
};

resumeInvite();
render(<App />, document.getElementById("app") as HTMLElement);
