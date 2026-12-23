import React, { useMemo, useState } from 'react';
import { useGameStore } from './store/useGameStore';
import { useT } from './i18n/i18n.js';
import { mintWorldSeed } from './world/worldMint.ts';
import { buildSaveData, savePosition } from './game/saveSchema.js';
import { listWorlds, readWorld, writeWorld, deleteWorld as deleteWorldSave, mintWorldId } from './game/worldSaves.js';
import { goToWorld, sessionStore } from './game/worldSwitch.js';
import { writeBootNote } from './game/worldBoot.js';
import { net } from './net/role.js';
import { keptBeforeVisit, putBackBeforeVisit } from './net/beforeVisit.ts';
import { reloadPage } from './game/pageReload.js';
import { lastPlayedText } from './ui/lastPlayed.js';
import { worldName } from './ui/worldName.ts';
import { Button, Icon, Modal, Panel, Toast } from './ui/primitives/index.js';
import './ui/panels/panelStrings.js';

// The worlds saved in this browser: save the one in play, start a new one, load or delete another.
export const WorldManager = ({ onClose }) => {
  const t = useT();
  const locale = useGameStore((s) => s.locale);
  const playing = useGameStore((s) => s._sessionWorldId);
  const [worlds, setWorlds] = useState(listWorlds);
  // On a visit of this player's own, nothing here is theirs to undo.
  const kept = useMemo(() => (net.save ? null : keptBeforeVisit()), [worlds]);
  const visitedAt = kept && lastPlayedText(kept.at, Date.now(), locale);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState(null); // { ok, key }
  const say = (ok, key) => setNotice({ ok, key });

  const saveCurrentWorld = () => {
    // The autosave's own writer (store saveActiveWorld), so the two cannot disagree: the slot this tab owns, or a new
    // one, under the world's own name, creation date and visibility, and refused, as the autosave is, over a newer save
    // from another tab.
    const s = useGameStore.getState();
    const saved = s.saveActiveWorld(savePosition(s));
    setWorlds(listWorlds());
    if (saved) say(true, 'world.saved');
    else say(false, useGameStore.getState().slotConflict ? 'save.otherTab' : 'world.saveFailed');
  };

  const createWorld = () => {
    if (!name.trim()) return say(false, 'world.nameFirst');
    try {
      const id = mintWorldId();
      // The new world's slot holds the store's INITIAL state, round-tripped through the save schema (B2b: a hand-rolled
      // blob cloned the old world). The switch then saves the world in play and reloads into a new world in this slot
      // (game/worldBoot.js): a new world made in place kept the old one's dragon, quests, chests and squad.
      const meta = { name: name.trim(), created_at: new Date().toISOString(), is_public: false, is_owner: true };
      const blob = buildSaveData(useGameStore.getInitialState(), { position: { x: 0, y: 18, z: 0 } });
      blob.game_state.worldSeed = mintWorldSeed(); // land nobody has seen (world/worldMint.ts)
      const refused = writeWorld(id, meta, blob) ? goToWorld({ fresh: true, world: id }) : 'world.createFailed';
      if (!refused) return say(true, 'world.created');
      // The new slot is taken back, so the list keeps no world this tab cannot switch to, and "nothing changed" is true.
      deleteWorldSave(id);
      return say(false, refused);
    } catch (error) {
      console.warn('LocalStorage create failed:', error);
      return say(false, 'world.createFailed');
    }
  };

  const loadWorld = (id) => {
    try {
      if (!readWorld(id)) throw new Error('Local save not found');
      // A world switch: save the world in play, then reload into this one (game/worldBoot.js).
      const refused = goToWorld({ world: id });
      if (refused) say(false, refused);
      else setNotice(null);
    } catch (error) {
      console.error('Error loading world:', error);
      say(false, 'world.loadFailed');
    }
  };

  // Friends dig and build in the world for real; this undoes a visit (net/beforeVisit.ts).
  const putBack = (world) => {
    if (!window.confirm(t('world.putBackAsk', { name: worldName(world, locale), when: visitedAt }))) return;
    const s = useGameStore.getState();
    const here = world.id === s._sessionWorldId;
    // The character keeps what it has now, so the world in play is saved first.
    if (here && s.gameStarted && !s.saveActiveWorld(savePosition(s))) return say(false, 'world.saveFailed');
    if (!putBackBeforeVisit(world.id)) return say(false, 'world.saveFailed');
    if (here) {
      // This page still stands in the world as it was left: it saves nothing more over it, and loads it again.
      useGameStore.setState({ _slotDeleted: true });
      if (sessionStore()) writeBootNote(sessionStore(), { world: world.id });
      reloadPage();
      return;
    }
    setWorlds(listWorlds());
    say(true, 'world.putBackDone');
  };

  const deleteWorld = (world) => {
    if (!window.confirm(t('world.deleteAsk', { name: worldName(world, locale) }))) return;
    try {
      deleteWorldSave(world.id);
      if (world.id === useGameStore.getState()._sessionWorldId) {
        // The world this tab plays: its next save (the autosave, the flush as the tab hides or closes) wrote it all back
        // under a new name. The tab stops saving it, and the page reloads as a plain visit: the newest world left, or
        // Start Adventure.
        useGameStore.setState({ _sessionWorldId: null, _slotDeleted: true });
        reloadPage();
        return;
      }
      setWorlds(listWorlds());
      say(true, 'world.deleted');
    } catch (error) {
      console.error('Error deleting world:', error);
      say(false, 'world.deleteFailed');
    }
  };

  return (
    <Modal testId="world-manager" label={t('world.manager')} onClose={onClose}
      className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in">
      <Panel variant="raise" className="w-[560px] max-w-[95vw] max-h-[90vh] flex flex-col overflow-hidden p-0">
        <div className="flex-none flex items-center justify-between px-5 py-4 bg-panel-raise border-b-chrome border-ink">
          <div className="flex items-center gap-3">
            <Icon name="globe" size={26} className="text-accent" />
            <span className="font-display text-xxl tracking-wide">{t('world.manager')}</span>
          </div>
          <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-11 h-11">
            <Icon name="close" size={18} />
          </Button>
        </div>

        <div className="min-h-0 overflow-y-auto scroll flex flex-col gap-4 px-5 py-5">
          {notice && <Toast status={notice.ok ? 'success' : 'danger'} className="w-full text-sm">{t(notice.key)}</Toast>}

          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
            <Button variant="secondary" onClick={saveCurrentWorld}><Icon name="save" size={18} />{t('world.save')}</Button>
            <Button variant={naming ? 'secondary' : 'primary'} onClick={() => setNaming(true)} data-testid="world-create-new">
              <Icon name="plus" size={18} />{t('world.createNew')}
            </Button>
          </div>

          {naming && (
            <Panel variant="inset" className="p-4">
              <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); createWorld(); }}>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-bold text-text-muted">{t('world.name')}</span>
                  <input type="text" autoFocus data-testid="world-name-field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40}
                    placeholder={t('world.namePlaceholder')} className="w-full min-h-11 rounded-sm border-chrome border-line bg-ink/70 px-3 text-base text-text placeholder:text-text-muted select-text" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => setNaming(false)}>{t('ui.cancel')}</Button>
                  <Button type="submit">{t('world.create')}</Button>
                </div>
              </form>
            </Panel>
          )}

          {worlds.length === 0 && <p className="py-6 text-center text-text-muted">{t('world.none')}</p>}
          <ul className="flex flex-col gap-2">
            {worlds.map((world) => (
              <li key={world.id} className="cut lit-row flex flex-wrap items-center gap-3 p-3" aria-current={world.id === playing} data-testid={`world-row-${world.id}`}>
                <div className="flex-1 min-w-0">
                  <h3 className="font-display text-md text-text truncate">{worldName(world, locale)}</h3>
                  <div className="text-xs text-text-muted">
                    {new Date(world.created_at).toLocaleDateString(locale)}
                    {world.id === playing && <span className="text-accent"> · {t('world.playing')}</span>}
                  </div>
                </div>
                <Button variant="secondary" size="sm" className="min-h-11" onClick={() => loadWorld(world.id)}>{t('world.load')}</Button>
                <Button variant="ghost" size="icon" text="text-danger" className="w-11 h-11" onClick={() => deleteWorld(world)}
                  aria-label={t('world.delete', { name: worldName(world, locale) })} data-testid={`world-delete-${world.id}`}>
                  <Icon name="trash" size={18} />
                </Button>
                {world.id === kept?.id && (
                  <Button variant="secondary" size="sm" className="basis-full min-h-11" onClick={() => putBack(world)} data-testid={`world-put-back-${world.id}`}>
                    <Icon name="replay" size={18} />{t('world.putBack', { when: visitedAt })}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Panel>
    </Modal>
  );
};
