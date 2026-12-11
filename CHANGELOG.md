# Changelog

## 1.1.0 — 2026-12-11

**Join from the Game Night page**
- Every room code now starts with this game's own letter, **B** (for example BKMT). The other
  three letters are still random. That first letter is how the Game Night page
  (friendgamenight.onrender.com) knows which game a code belongs to, so a friend can tap
  "Join a game" there, type the code, and land in this room without being sent this game's link.
- New `/rooms` address: lists the rooms open right now (code, how many people are in, and whether
  the game has started; no names) for that "Join a game" button. Only the Game Night page may read
  it from another site. Rooms quiet for 45 minutes are left off the list.
- Nothing else changed: same rules, same screens.

## 1.0.0 — 2026-11-05

First version. Classic 75-ball bingo and lists of your own; eleven patterns played as rounds worth points; 1–3 cards per player; tap-to-daub or auto-daub; an automatic caller with a spinning cage, a glossy ball, the board, a spoken voice and a pace of your choosing (or manual); BINGO claims checked on the TV with a drum roll, shared wins on the same ball, false bingos with a buzzer and a lockout; standings, champion and awards; bots; private chat; jump in mid-game; reconnect and restart survival. Same join flow as the other six games.
