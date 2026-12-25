// The rules of the game. They run here, on your server: a page can only ask.
import { serveActivity } from "@zrzur/sdk/activities/server";
const WIDTH = 7, HEIGHT = 6;
const newGame = () => ({ cells: Array(WIDTH * HEIGHT).fill(null), turn: 0, winner: null });

serveActivity({
  page: new URL("page/", import.meta.url),
  // What everybody sees. Change room.state below, and every page gets it.
  state: () => ({ ...newGame(), players: [null, null] }),

  joined: sitDown,
  left(room, person) {
    const seat = room.state.players.indexOf(person.id);
    if (seat < 0) return; // only watched
    Object.assign(room.state, newGame()).players[seat] = null;
    sitDown(room);
  },

  // room.send({ drop: 3 }) in the page arrives here. Check everything in it.
  message(room, person, { drop, again }) {
    const { cells, players, turn, winner } = room.state;
    if (again && winner !== null && players.includes(person.id)) Object.assign(room.state, newGame());
    if (winner !== null || players[turn] !== person.id || players.includes(null)) return;
    if (!Number.isInteger(drop) || drop < 0 || drop >= WIDTH) return;
    const place = cells.findLastIndex((cell, i) => cell === null && i % WIDTH === drop);
    if (place < 0) return; // this column is full
    cells[place] = turn;
    if (fourInARow(cells, drop, Math.floor(place / WIDTH))) room.state.winner = turn;
    else if (!cells.includes(null)) room.state.winner = "nobody";
    room.state.turn = 1 - turn;
  },
});

/** The first two play, everybody else watches until a seat is free */
function sitDown(room) {
  const { players } = room.state;
  for (const { id } of room.people) if (players.includes(null) && !players.includes(id)) players[players.indexOf(null)] = id;
}

function fourInARow(cells, x, y) {
  const at = (x, y) => (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT ? cells[y * WIDTH + x] : null);
  const count = (dx, dy, n = 1) => (at(x + dx * n, y + dy * n) === at(x, y) ? count(dx, dy, n + 1) : n - 1);
  return [[1, 0], [0, 1], [1, 1], [1, -1]].some(([dx, dy]) => count(dx, dy) + count(-dx, -dy) >= 3);
}
