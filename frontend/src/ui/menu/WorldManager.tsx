import React, { useCallback, useState, type ComponentProps } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import { mintWorldSeed } from '../../world/worldMint.ts';
import { readPrologueEligible } from '../../game/prologueFlags.ts';
import { buildSaveData, savePosition } from '../../game/saveSchema.ts';
import { listWorlds, readWorld, writeWorld, renameWorld, unnamed, deleteWorld as deleteWorldSave, deleteWorldByHand, mintWorldId, type WorldEntry } from '../../game/worldSaves.ts';
import { goToWorld, sessionStore } from '../../game/worldSwitch.ts';
import { writeBootNote } from '../../game/worldBoot.ts';
import { reloadPage } from '../../game/pageReload.ts';
import { inSession, leadsWorld, net } from '../../net/role.ts';
import { ownPress } from '../../input/ownPress.ts';
import { keptBeforeVisit, putBackBeforeVisit } from '../../net/beforeVisit.ts';
import { lastPlayedText } from '../lastPlayed.ts';
import { aName, worldName } from '../worldName.ts';
import { MenuPage, Heading } from './MenuPage.jsx';
import { Button, Icon } from '../primitives/index.ts';
import { BringWorlds, TakeWorld } from '../worlds/Carry.tsx';
import { KeepHero } from '../worlds/KeepHero.tsx';
import { landsAllHere, type Landed } from '../../game/worldCode.ts';
import { keepStorage } from '../../game/keepStorage.ts';
import { byDock, onlyCopiesKeep, safariForgets } from '../keepWorlds.ts';

/** The worlds this browser keeps, the one in play first and then the latest played, each with what its save holds of the
 *  player. `named` is the player's own name for it, '' for none; `visited` is when friends came into the one that can be put
 *  back as it was before them. In a friend's world none can be: what the visit saves would undo it. */
type World = ReturnType<typeof readWorlds>[number];
function readWorlds(playing: string | null) {
  const when = (w: WorldEntry) => Date.parse(w.saved_at || w.created_at || '') || 0;
  const kept = net.save ? null : keptBeforeVisit();
  return listWorlds().map((w) => {
    const data = readWorld(w.id);
    return {
      id: w.id, named: unnamed(w) ? '' : w.name || '', at: w.saved_at || w.created_at, playing: w.id === playing, visited: w.id === kept?.id ? kept.at : null,
      level: data?.progression?.level ?? 1, nights: data?.progression?.nightCount ?? 0, won: !!data?.game_state?.gameWon, meta: w,
    };
  }).sort((a, b) => Number(b.playing) - Number(a.playing) || when(b.meta) - when(a.meta));
}

/** What a world's row can be asked for besides being played. */
type Doing = 'play' | 'rename' | 'delete' | 'putBack' | 'take';

/** One line that is typed into: a new world's name, or a world's next one. It begins with a name to take, and the die has more. */
function NameLine({ value = '', placeholder, done, onDone, onCancel, testId }: { value?: string; placeholder: string; done: string; onDone: (name: string) => void; onCancel: () => void; testId: string }) {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const [name, setName] = useState(() => value || aName(locale));
  const field = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { field.current?.focus(); field.current?.select(); }, []);
  return (
    <form className="world-name" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onDone(name.trim()); }}>
      <input ref={field} type="text" maxLength={40} autoComplete="off" data-testid={testId} aria-label={t('worlds.name')} placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} className="field" />
      <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.anotherName')} aria-label={t('worlds.anotherName')} data-testid="world-name-another" onClick={() => setName((was) => aName(locale, was))}><Icon name="dice" size={24} /></Button>
      <Button type="submit" data-testid="world-name-done" disabled={!name.trim()}>{done}</Button>
      <Button variant="ghost" onClick={onCancel}>{t('worlds.cancel')}</Button>
    </form>
  );
}

/** Every world of the player's, and the way to another. `onPlay` goes into the one this tab already holds. */
export const WorldManager = ({ onClose, onPlay, onOpenHomeScreen }: { onClose: () => void; onPlay?: () => void; onOpenHomeScreen?: () => void }) => {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const playingId = useGameStore((s) => s._sessionWorldId);
  const [worlds, setWorlds] = useState(() => readWorlds(playingId));
  // The row being renamed or asked about, or 'new' or 'bring' for the lines at the top.
  const [open, setOpen] = useState<'new' | 'bring' | { id: string; doing: Doing } | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const say = useCallback((ok: boolean, key: Line) => setSaid({ ok, text: t(key) }), [t]);
  // Nobody has played what the title holds, so there is nothing of it to save: a save there made it the last one played.
  const inPlay = useGameStore((s) => s.gameStarted);
  // Friends are in the world this page would leave, and the page takes them home with it.
  const hosting = inSession() && leadsWorld(), alsoFriends = (text: string, leaves = true) => (hosting && leaves ? `${text} ${t('worlds.friendsGo')}` : text);
  const refresh = () => { setWorlds(readWorlds(playingId)); setOpen(null); };

  const saveNow = () => {
    // The autosave's own writer (store saveActiveWorld), so the two cannot disagree: refused, as the autosave is, over a
    // newer save from another tab.
    const s = useGameStore.getState();
    const saved = s.saveActiveWorld(savePosition(s));
    if (saved) keepStorage(true);
    refresh();
    say(saved, saved ? 'worlds.saved' : useGameStore.getState().slotConflict ? 'save.otherTab' : 'worlds.saveFailed');
  };

  const create = (name: string) => {
    const id = mintWorldId();
    // The new world's slot holds the store's INITIAL state, round-tripped through the save schema. The switch then saves the
    // world in play and reloads into a new world in this slot (game/worldBoot.js): a new world made in place kept the old
    // one's dragon, quests, chests and squad.
    const blob = buildSaveData(useGameStore.getInitialState(), { position: { x: 0, y: 18, z: 0 } });
    blob.game_state.worldSeed = mintWorldSeed(); // land nobody has seen (world/worldMint.ts)
    blob.game_state.hearthLit = !readPrologueEligible(); // as startNewWorld: a refresh before Start loads this blob
    if (!writeWorld(id, { name, created_at: new Date().toISOString(), is_owner: true }, blob)) {
      deleteWorldSave(id);
      say(false, 'worlds.saveFailed');
      return;
    }
    const refused = goToWorld({ fresh: true, world: id });
    if (!refused) return;
    // The new slot is taken back, so the list keeps no world this tab cannot switch to, and "nothing changed" is true.
    deleteWorldSave(id);
    refresh();
    say(false, refused);
  };

  const enter = (w: World) => {
    if (w.playing) { (onPlay ?? onClose)(); return; }
    if (!readWorld(w.id)) { refresh(); say(false, 'worlds.gone'); return; }
    if (hosting && doing(w) !== 'play') { setOpen({ id: w.id, doing: 'play' }); return; }
    // A world switch: save the world in play, then reload into this one (game/worldBoot.js).
    const refused = goToWorld({ world: w.id });
    if (refused) { setOpen(null); say(false, refused); }
  };

  const rename = (w: World, name: string) => {
    const ok = renameWorld(w.id, name);
    // The title behind this names the world it opened, or the one it holds back.
    const { continueWorld, bootHeld } = useGameStore.getState();
    if (ok && continueWorld?.id === w.id) useGameStore.setState({ continueWorld: { ...continueWorld, name } });
    if (ok && bootHeld?.id === w.id) useGameStore.setState({ bootHeld: { ...bootHeld, name } });
    refresh();
    say(ok, ok ? 'worlds.renamed' : 'worlds.saveFailed');
  };

  const remove = (w: World) => {
    deleteWorldByHand(w.id);
    if (w.playing) {
      // The world this tab plays: its next save (the autosave, the flush as the tab hides or closes) would write it all back.
      // The tab stops saving it, and the page reloads as a plain visit: the newest world left, or a first adventure.
      useGameStore.setState({ _sessionWorldId: null, _slotDeleted: true });
      reloadPage();
      return;
    }
    const { bootHeld, gameStarted } = useGameStore.getState();
    if (bootHeld?.id === w.id) {
      // The title behind this holds it back and offers to open it anyway: it goes on with the newest world left, as on any visit.
      useGameStore.setState({ bootHeld: null });
      if (!gameStarted && listWorlds().length) { reloadPage(); return; }
    }
    refresh();
    say(true, 'worlds.deleted');
  };

  const askDelete = (w: World) => {
    // On a visit everything the hero earns is saved into their own world, and with it gone nothing would be (net/boot.tsx saveHome).
    if (w.id === net.home?.()) { setOpen(null); say(false, 'worlds.heroHome'); } else setOpen({ id: w.id, doing: 'delete' });
  };

  // Friends dig and build in the world for real; this undoes a visit (net/beforeVisit.ts).
  const putBack = (w: World) => {
    const s = useGameStore.getState();
    // The character keeps what it has now, so the world in play is saved first.
    const done = (!w.playing || !s.gameStarted || s.saveActiveWorld(savePosition(s))) && putBackBeforeVisit(w.id);
    if (done && w.playing) {
      // This page still stands in the world as it was left: it saves nothing more over it, and loads it again.
      useGameStore.setState({ _slotDeleted: true });
      const tab = sessionStore();
      if (tab) writeBootNote(tab, { world: w.id });
      reloadPage();
      return;
    }
    refresh();
    say(done, done ? 'worlds.putBackDone' : useGameStore.getState().slotConflict ? 'save.otherTab' : 'worlds.saveFailed');
  };

  // The world in play is taken as it stands now, not as it was last saved.
  const take = (w: World) => {
    const s = useGameStore.getState();
    if ((w.playing || w.id === net.home?.()) && s.gameStarted && !s.saveActiveWorld(savePosition(s))) { say(false, useGameStore.getState().slotConflict ? 'save.otherTab' : 'worlds.saveFailed'); return; }
    setOpen({ id: w.id, doing: 'take' });
  };

  // Behind this page stands a title with no world to go on with: it opens again with the newest that came, and reads what was set
  // where they came from.
  const landed = (came: Landed) => {
    const { ids, had, full } = came, { gameStarted, continueWorld, _sessionWorldId, bootHeld } = useGameStore.getState();
    const world = had < ids.length && !gameStarted && !continueWorld && !_sessionWorldId && ids.find((id) => id !== bootHeld?.id);
    if (world) goToWorld({ world, ...(full && { noRoom: true }), ...(!landsAllHere(came) && { noLand: true }) }, true);
    else setWorlds(readWorlds(playingId));
  };

  /** Worlds of a kept hero came: the one the title behind this page holds may be among them, and is opened again as it is now. */
  const heroCame = (ids: string[]) => {
    const { gameStarted, _sessionWorldId } = useGameStore.getState();
    if (!gameStarted && _sessionWorldId && ids.includes(_sessionWorldId)) goToWorld({ world: readWorld(_sessionWorldId) ? _sessionWorldId : readWorlds(null)[0]?.id }, true);
    else landed({ ids, had: 0, full: 0 });
  };

  const doing = (w: World) => (open && typeof open === 'object' && open.id === w.id ? open.doing : null);
  const nameOf = (w: World) => worldName({ id: w.id, name: w.named }, locale);
  const visitedAgo = (w: World) => lastPlayedText(w.visited, Date.now(), locale) ?? '';
  // A question in the row's own place: the way out first, then what it is about.
  const ask = (text: string, no: string, yes: string, does: () => void, props: Partial<ComponentProps<typeof Button>> & { 'data-testid': string }) => (
    <div className="world-ask" role="alertdialog" aria-label={yes}>
      <p>{text}</p>
      <Button variant="secondary" onClick={() => setOpen(null)} {...ownPress(no)}>{no}</Button>
      <Button {...props} onClick={does} {...ownPress(yes)}>{yes}</Button>
    </div>
  );
  return (
    <MenuPage testId="worlds-panel" label={t('menu.worlds')} onClose={onClose} fromSettings>
      <Heading note={worlds.length || null}>{t('menu.worlds')}</Heading>
      <p className={`counter-said worlds-said ${said ? (said.ok ? 'text-success' : 'text-danger') : ''}`} role="status">{said && <><Icon name={said.ok ? 'check' : 'warning'} size={18} />{said.text}</>}</p>
      <div className="menu-scroll worlds">
        {open === 'new'
          ? <div className="cut lit-row world"><NameLine placeholder={t('worlds.namePlaceholder')} done={t('worlds.create')} testId="world-name-field" onDone={create} onCancel={() => setOpen(null)} />{hosting && <p className="counter-note">{t('worlds.friendsGo')}</p>}</div>
          : <button type="button" className="cut lit-row world world-new" data-testid="world-create-new" onClick={() => setOpen('new')}><Icon name="plus" size={26} className="text-accent" />{t('menu.newWorld')}</button>}
        {open === 'bring'
          ? <div className="cut lit-row world"><BringWorlds say={say} onLanded={landed} onDone={() => setOpen(null)} /></div>
          : <button type="button" className="cut lit-row world world-new" data-testid="world-bring" onClick={() => setOpen('bring')}><Icon name="to-home" size={26} className="text-accent" />{t('worlds.bring')}</button>}
        <KeepHero say={say} onCame={heroCame} />
        {onOpenHomeScreen && worlds.length > 0 && safariForgets() && (
          <div className="cut lit-row world" data-testid="worlds-safari">
            <Icon name="to-home" size={30} className="text-accent" />
            <div className="world-ask"><p>{t(byDock() ? 'home.forgets.dock' : 'home.forgets')}</p><Button variant="secondary" onClick={onOpenHomeScreen} data-testid="worlds-safari-how">{t('home.how')}</Button></div>
          </div>
        )}
        {worlds.length > 0 && onlyCopiesKeep() && <div className="cut lit-row world" data-testid="worlds-safari"><Icon name="share" size={30} className="text-accent" /><div className="world-ask"><p>{t('home.forgets.copy')}</p></div></div>}
        {worlds.map((w) => (
          <div key={w.id} className="cut lit-row world" aria-current={w.playing || undefined} data-testid={`world-${w.id}`}>
            {doing(w) === 'rename' ? <NameLine value={nameOf(w)} placeholder={t('worlds.namePlaceholder')} done={t('worlds.save')} testId="world-rename-field" onDone={(name) => rename(w, name)} onCancel={() => setOpen(null)} />
              : doing(w) === 'delete' ? ask(alsoFriends(t('worlds.deleteAsk', { name: nameOf(w) }), w.playing), t('worlds.keep'), t('worlds.delete'), () => remove(w), { variant: 'danger', 'data-testid': `world-delete-yes-${w.id}` })
              : doing(w) === 'play' ? ask(alsoFriends(t('worlds.playAsk', { name: nameOf(w) })), t('worlds.cancel'), t('worlds.play'), () => enter(w), { variant: 'primary', 'data-testid': `world-play-yes-${w.id}` })
              : doing(w) === 'putBack' ? ask(alsoFriends(t('worlds.putBackAsk', { name: nameOf(w), when: visitedAgo(w) }), w.playing), t('worlds.cancel'), t('worlds.putBack'), () => putBack(w), { variant: 'primary', 'data-testid': `world-put-back-yes-${w.id}` })
              : doing(w) === 'take' ? <TakeWorld id={w.id} name={nameOf(w)} say={say} onDone={() => setOpen(null)} />
              : <>
                <Icon name={w.won ? 'crown' : 'hearth'} size={34} className={w.playing || w.won ? 'text-accent' : 'text-text-muted'} />
                <div className="world-what">
                  <b>{nameOf(w)}</b>
                  <small>{[w.playing && t('worlds.here'), t('ui.level', { n: w.level }), t(w.nights === 1 ? 'worlds.night' : 'worlds.nights', { n: w.nights }), lastPlayedText(w.at, Date.now(), locale)].filter(Boolean).join(' · ')}</small>
                </div>
                <div className="world-do">
                  {w.playing && inPlay && <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.saveNow')} aria-label={t('worlds.saveNow')} data-testid="world-save" onClick={saveNow}><Icon name="save" size={20} /></Button>}
                  <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.rename')} aria-label={`${t('worlds.rename')}: ${nameOf(w)}`} data-testid={`world-rename-${w.id}`} onClick={() => setOpen({ id: w.id, doing: 'rename' })}><Icon name="pencil" size={20} /></Button>
                  <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.take')} aria-label={`${t('worlds.take')}: ${nameOf(w)}`} data-testid={`world-take-${w.id}`} onClick={() => take(w)}><Icon name="share" size={20} /></Button>
                  <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.delete')} aria-label={`${t('worlds.delete')}: ${nameOf(w)}`} data-testid={`world-delete-${w.id}`} onClick={() => askDelete(w)}><Icon name="trash" size={20} /></Button>
                  <Button variant={w.playing ? 'primary' : 'secondary'} data-testid={`world-load-${w.id}`} onClick={() => enter(w)}>{t(w.playing ? 'menu.continue' : 'worlds.play')}</Button>
                </div>
                {w.visited && <Button variant="secondary" className="world-visited" data-testid={`world-put-back-${w.id}`} onClick={() => setOpen({ id: w.id, doing: 'putBack' })}><Icon name="replay" size={18} />{t('worlds.beforeVisit', { when: visitedAgo(w) })}</Button>}
              </>}
          </div>
        ))}
        {worlds.length === 0 && <p className="counter-note">{t('worlds.none')}</p>}
      </div>
    </MenuPage>
  );
};
