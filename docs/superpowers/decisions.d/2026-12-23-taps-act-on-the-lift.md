# A tap on Pause, a hotbar slot, the gear or a tray row acts on the lift

A browser makes no click of a tap while another finger is down, so those controls did nothing while a thumb held the stick.
Measured in Chromium with a second finger: `pointerdown touchstart pointerup touchend` arrive, `click` never does.

They now act on `touchend` and call it off (`preventDefault`), so no click follows (`input/touchTap.ts`). That click was the
reason they waited for one: it is hit-tested after the lift's handlers, on whatever they had just put under the finger, and
resumed play from the resume overlay. `pointerup` would not do: preventing it calls off nothing. The two-finger e2e held
back from PR #123 lifted the wrong finger: CDP's `touchEnd` lists the fingers that LIFT, not those that stay.

The World Manager is rebuilt on the panels' own shell. It drew under the touch controls and in no colours of ours. Its
Public Worlds tab and "Make world public" box are gone: cloud worlds went with the accounts, so neither ever did anything.
