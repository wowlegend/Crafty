import React, { useState } from 'react';
import { useGameStore } from './store/useGameStore.jsx';
import { useT, type Line } from './i18n/i18n.ts';
import { mintWorldSeed } from './world/worldMint.ts';
import { buildSaveData, savePosition } from './game/saveSchema.ts';
import { listWorlds, readWorld, writeWorld, renameWorld, deleteWorld as deleteWorldSave, mintWorldId, type WorldEntry } from './game/worldSaves.ts';
import { goToWorld } from './game/worldSwitch.ts';
import { reloadPage } from './game/pageReload.ts';
import { lastPlayedText } from './ui/lastPlayed.ts';
import { MenuPage, Heading } from './ui/menu/MenuPage.jsx';
import { Button, Icon } from './ui/primitives/index.ts';

/** The worlds this browser keeps, the one in play first and then the latest played, each with what its save holds of the
 *  player. A name an autosave made (`Save_<time>`) is no name. */
type World = ReturnType<typeof readWorlds>[number];
function readWorlds(playing: string | null) {
  const when = (w: WorldEntry) => Date.parse(w.saved_at || w.created_at || '') || 0;
  return listWorlds().map((w) => {
    const data = readWorld(w.id);
    return {
      id: w.id, name: typeof w.name === 'string' && !w.name.startsWith('Save_') ? w.name : '', at: w.saved_at || w.created_at, playing: w.id === playing,
      level: data?.progression?.level ?? 1, nights: data?.progression?.nightCount ?? 0, won: !!data?.game_state?.gameWon, meta: w,
    };
  }).sort((a, b) => Number(b.playing) - Number(a.playing) || when(b.meta) - when(a.meta));
}

/** One line that is typed into: a new world's name, or a world's next one. */
function NameLine({ value = '', placeholder, done, onDone, onCancel, testId }: { value?: string; placeholder: string; done: string; onDone: (name: string) => void; onCancel: () => void; testId: string }) {
  const t = useT();
  const [name, setName] = useState(value);
  const field = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { field.current?.focus(); field.current?.select(); }, []);
  return (
    <form className="world-name" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onDone(name.trim()); }}>
      <input ref={field} type="text" maxLength={40} autoComplete="off" data-testid={testId} aria-label={t('worlds.name')} placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} className="field" />
      <Button type="submit" data-testid="world-name-done" disabled={!name.trim()}>{done}</Button>
      <Button variant="ghost" onClick={onCancel}>{t('worlds.cancel')}</Button>
    </form>
  );
}

/** Every world of the player's, and the way to another. `onPlay` goes into the one this tab already holds. */
export const WorldManager = ({ onClose, onBack, onPlay }: { onClose: () => void; onBack?: () => void; onPlay?: () => void }) => {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const playingId = useGameStore((s) => s._sessionWorldId);
  const [worlds, setWorlds] = useState(() => readWorlds(playingId));
  // The row being renamed or asked about: { id, doing: 'rename' | 'delete' }, or 'new' for the line at the top.
  const [open, setOpen] = useState<'new' | { id: string; doing: 'rename' | 'delete' } | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const say = (ok: boolean, key: Line) => setSaid({ ok, text: t(key) });
  const refresh = () => { setWorlds(readWorlds(playingId)); setOpen(null); };

  const saveNow = () => {
    // The autosave's own writer (store saveActiveWorld), so the two cannot disagree: refused, as the autosave is, over a
    // newer save from another tab.
    const s = useGameStore.getState();
    const saved = s.saveActiveWorld(savePosition(s));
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
    if (!writeWorld(id, { name, created_at: new Date().toISOString(), is_owner: true }, blob)) {
      deleteWorldSave(id);
      say(false, 'worlds.saveFailed');
      return;
    }
    if (goToWorld({ fresh: true, world: id })) return;
    // The switch was refused (sessionStorage took no note): the new slot is taken back, so the list keeps no world this tab
    // cannot switch to, and the refusal's "nothing changed" is true.
    deleteWorldSave(id);
    refresh();
    say(false, 'save.switchRefused');
  };

  const enter = (w: World) => {
    if (w.playing) { (onPlay ?? onClose)(); return; }
    if (!readWorld(w.id)) { refresh(); say(false, 'worlds.gone'); return; }
    // A world switch: save the world in play, then reload into this one (game/worldBoot.js).
    if (!goToWorld({ world: w.id })) say(false, 'save.switchRefused');
  };

  const rename = (w: World, name: string) => { const ok = renameWorld(w.id, name); refresh(); say(ok, ok ? 'worlds.renamed' : 'worlds.saveFailed'); };

  const remove = (w: World) => {
    deleteWorldSave(w.id);
    if (w.playing) {
      // The world this tab plays: its next save (the autosave, the flush as the tab hides or closes) would write it all back.
      // The tab stops saving it, and the page reloads as a plain visit: the newest world left, or a first adventure.
      useGameStore.setState({ _sessionWorldId: null, _slotDeleted: true });
      reloadPage();
      return;
    }
    refresh();
    say(true, 'worlds.deleted');
  };

  const doing = (w: World) => (open && open !== 'new' && open.id === w.id ? open.doing : null);
  const nameOf = (w: World) => w.name || t('worlds.unnamed');
  return (
    <MenuPage testId="worlds-panel" label={t('menu.worlds')} onClose={onClose} onBack={onBack}>
      <Heading note={worlds.length || null}>{t('menu.worlds')}</Heading>
      <p className={`counter-said worlds-said ${said ? (said.ok ? 'text-success' : 'text-danger') : ''}`} role="status">{said && <><Icon name={said.ok ? 'check' : 'warning'} size={18} />{said.text}</>}</p>
      <div className="menu-scroll worlds">
        {open === 'new'
          ? <div className="cut lit-row world"><NameLine placeholder={t('worlds.namePlaceholder')} done={t('worlds.create')} testId="world-name-field" onDone={create} onCancel={() => setOpen(null)} /></div>
          : <button type="button" className="cut lit-row world world-new" data-testid="world-create-new" onClick={() => setOpen('new')}><Icon name="plus" size={26} className="text-accent" />{t('menu.newWorld')}</button>}
        {worlds.map((w) => (
          <div key={w.id} className="cut lit-row world" aria-current={w.playing || undefined} data-testid={`world-${w.id}`}>
            {doing(w) === 'rename' ? <NameLine value={w.name} placeholder={t('worlds.namePlaceholder')} done={t('worlds.save')} testId="world-rename-field" onDone={(name) => rename(w, name)} onCancel={() => setOpen(null)} />
              : doing(w) === 'delete' ? (
                <div className="world-ask" role="alertdialog" aria-label={t('worlds.delete')}>
                  <p>{t('worlds.deleteAsk', { name: nameOf(w) })}</p>
                  <Button variant="secondary" onClick={() => setOpen(null)}>{t('worlds.keep')}</Button>
                  <Button variant="danger" data-testid={`world-delete-yes-${w.id}`} onClick={() => remove(w)}>{t('worlds.delete')}</Button>
                </div>
              ) : <>
                <Icon name={w.won ? 'crown' : 'hearth'} size={34} className={w.playing || w.won ? 'text-accent' : 'text-text-muted'} />
                <div className="world-what">
                  <b className={w.name ? '' : 'text-text-muted'}>{nameOf(w)}</b>
                  <small>{[w.playing && t('worlds.here'), t('ui.level', { n: w.level }), t(w.nights === 1 ? 'worlds.night' : 'worlds.nights', { n: w.nights }), lastPlayedText(w.at, Date.now(), locale)].filter(Boolean).join(' · ')}</small>
                </div>
                <div className="world-do">
                  {w.playing && <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.saveNow')} aria-label={t('worlds.saveNow')} data-testid="world-save" onClick={saveNow}><Icon name="save" size={20} /></Button>}
                  <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.rename')} aria-label={`${t('worlds.rename')}: ${nameOf(w)}`} data-testid={`world-rename-${w.id}`} onClick={() => setOpen({ id: w.id, doing: 'rename' })}><Icon name="pencil" size={20} /></Button>
                  <Button variant="ghost" size="icon" className="w-11 h-11" title={t('worlds.delete')} aria-label={`${t('worlds.delete')}: ${nameOf(w)}`} data-testid={`world-delete-${w.id}`} onClick={() => setOpen({ id: w.id, doing: 'delete' })}><Icon name="trash" size={20} /></Button>
                  <Button variant={w.playing ? 'primary' : 'secondary'} data-testid={`world-load-${w.id}`} onClick={() => enter(w)}>{t(w.playing ? 'menu.continue' : 'worlds.play')}</Button>
                </div>
              </>}
          </div>
        ))}
        {worlds.length === 0 && <p className="counter-note">{t('worlds.none')}</p>}
      </div>
    </MenuPage>
  );
};
