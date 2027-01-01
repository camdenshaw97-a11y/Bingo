# Changelog

## 1.10.0 — 2027-01-01

- The launcher's "Manage running games" panel can now watch this game: with the admin PIN it opens the TV's
  view of a room, without sound and without any controls. A watcher doesn't count as a TV or a player.

## 1.9.0 — 2027-01-01

- Game Night's launcher can now end a game that was left running. With the admin PIN, its "Manage running
  games" panel lists the rooms open here and ends any of them. Every TV and phone in an ended room shows
  "This game was ended" and forgets it, so the room can't come back by itself. Saved games are kept.
- The same panel shows who is connected right now, by name.

## 1.8.0 — 2026-12-26

**The look and controls of the newer games**
- **New TV lobby**: twelve seats that fill in as people join, the game in four steps, and tonight's rounds and settings as tiles. Click one to change it. The small print during the game is bigger.
- **New phone screens**: a top bar with the room code, How to play and the menu, and more room for your card. Leaving the game is in the menu.
- **Admin panel**: menu, Admin controls, then the PIN. Pause, call a ball, skip, slow the caller down or speed it up, end a round nobody will win, shout BINGO for someone who's away, fix a score, hand over the captaincy, rename, kick or block.
- **Pause anywhere**, from the captain's phone, an admin's or the TV. Between balls your card stays on your phone so you can catch up. A paused game stays paused through a server restart.
- **The captain's phone sets up the night**: rounds, cards, pace, daubing, voice, bots, and lists of your own. The TV still can too. The pace can also change mid-game.
- **How close was it?** After the last round, a chart of how many squares everyone still needed, ball by ball. It also says who had a bingo and never shouted.
- Fixed: a phone that was kicked could rejoin with its old key. The star on the FREE square no longer spills over.
- The admin panel needs `ADMIN_PIN` set on the server. Without it the panel stays locked and the game plays as before.

## 1.7.0 — 2026-12-26

**A walkthrough for first-time hosts**
- The TV now walks people through the start, one step at a time: whoever is in charge scans in first, then everyone else joins,
  and it says who has to tap start. It leaves by itself when the game starts.
- On the phone in charge, a card says what to do next, with a start button when the game is ready.
- "Skip the walkthrough" (TV) and "Hide" (phone) are remembered. A small button brings it back.
- Opening the TV page on a phone now offers to set that phone up as the TV, full screen, from Game Night.
- It is the same file, guide.js, in every game. It only reads the lobby and presses its buttons.

## 1.6.0 — 2026-12-19

- **Phones only.** No TV needed any more. On the join screen, type your name and tap **No TV? Start a phones-only game**: that phone starts the room and joins it, and everyone else joins with its code as usual.
- In a phones-only game every phone gets a **Board** button that shows the TV screen right on the phone, full size and turned sideways. The phone that started the game sees the real TV screen there, so its settings and buttons work; everyone else sees a view-only copy with the sound off.
- The starting phone keeps the TV screen running out of sight, so the room keeps its big-screen controls, sound and backup: a refresh, or a server restart, brings the game back from that phone.
- A game started on a TV works exactly as before; the Board button only shows in phones-only games.
- Shared code: `phones.js` (the same file in every TV-led game), a few lines in `tv.html` (`?frame=own|view`), and a `phones` flag on the room in `server.js`.

## 1.5.0 — 2026-12-17

- **Player profiles.** A phone with a Game Night profile now shows a "Play as" switch on the join screen: Guest (the default) or the player's own profile. Phones without a profile get a small "Track your stats" link to the hub.
- When a game ends, the results of everyone who played as their profile are saved to their stats on the Game Night hub (win or loss, score, and a few numbers from this game). Guests and bots are never saved, and nothing is sent when nobody played as a profile.
- Saving needs `RESULTS_KEY` on Render (the `game-night-profiles` env group). Without it the game plays exactly as before.
- Shared code: `profiles.js` (the server side) and the "Game Night profiles" block at the end of `common.js`. Master copies live in the Game-Night repo under `profiles/`.

## 1.4.0 — 2026-12-17

**Back to Game Night**
- Every phone and TV page now has a way back to the Game Night page (friendgamenight.onrender.com) to switch games. It is the same in every game on Game Night.
- Phone: a small house button at the left of the status bar while you're in a game, and in the top-left corner on the join screen.
- TV: a "Game Night" tab at the top. It fades away after a few seconds so it stays off the screen, and comes back when you move the mouse.
- If the page is in a room it asks first ("Switch games?"), since leaving takes this phone out of the game, or takes the big screen away. On the join screen it goes straight back.

## 1.3.0 — 2026-12-14

**Bot difficulty, bot by bot**
- Every bot on the TV's "At the table" list now has its own difficulty slider: Rookie, Easy, Normal, Hard or Expert. New bots start at Normal, which plays exactly like bots did before. Slide it and let go; it takes effect straight away, even in the middle of a round.
- Rookie and Easy bots daub slowly, sometimes overlook a called number for a few balls, take longer to notice they have a bingo, and are more likely to shout a false bingo. Hard bots are quick and rarely jump the gun. Expert bots daub almost the moment a ball drops, shout as soon as they have it, and never false-shout.
- The setting is kept if the server restarts mid-game.

## 1.2.0 — 2026-12-11

**Your card fits on small phones**
- On shorter phones the whole card now sits above the BINGO! button. Before, the bottom row was hidden behind the button even on an iPhone 14-size screen, and you had to scroll to see it. The strip above the card is tighter on short screens (the pattern's one-line description is hidden and the last-called balls are smaller), and if the card still would not fit, it shrinks just enough to clear the button (never below 250 px wide). Checked at 360×640, 375×667, 390×844 and 430×932. The very smallest phones (320×568) still scroll a little.

**Phones**
- A new screen now always opens at its top. Before, the scroll from the join page (or from the phone's keyboard) carried over after joining, so the top of the lobby or the game (your name, the room code) could open cut off.

**Join a game list**
- The Game Night page's "Join a game" list no longer offers a room that everyone has left. The `/rooms` list now counts only the phones connected right now, and leaves off a room with no phone and no TV open. Before, a finished or abandoned game stayed on the list, with its old player count, for up to 45 minutes.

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
