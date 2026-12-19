
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const rooms = new Map();
const MAX_PLAYERS = 4;

app.use(express.static("public"));

app.get("/", (req, res) => {
  res.json({
    game: "JJK: Cursed Showdown",
    status: "Online",
    rooms: rooms.size
  });
});

function makeRoomCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function cleanCharacter(character) {
  const allowed = [
    "Gojo", "Sukuna", "Yuji", "Megumi", "Yuta",
    "Maki", "Toge", "Nanami", "Todo", "Choso",
    "Mahito", "Jogo", "Toji"
  ];

  return allowed.includes(character) ? character : "Yuji";
}

function publicRoom(room) {
  return {
    code: room.code,
    mode: room.mode,
    players: [...room.players.values()].map(p => ({
      id: p.id,
      character: p.character,
      team: p.team,
      x: p.x,
      z: p.z,
      hp: p.hp
    }))
  };
}

io.on("connection", socket => {
  console.log("Player connected:", socket.id);

  socket.on("room:create", (data = {}, reply = () => {}) => {
    const mode = data.mode === "teams" ? "teams" : "ffa";

    let code;
    do {
      code = makeRoomCode();
    } while (rooms.has(code));

    const room = {
      code,
      mode,
      players: new Map(),
      started: false
    };

    rooms.set(code, room);

    joinPlayer(socket, room, data.character, reply);
  });

  socket.on("room:join", (data = {}, reply = () => {}) => {
    const code = String(data.code || "").toUpperCase();
    const room = rooms.get(code);

    if (!room) {
      return reply({ ok: false, error: "Room not found." });
    }

    if (room.started) {
      return reply({ ok: false, error: "Match already started." });
    }

    if (room.players.size >= MAX_PLAYERS) {
      return reply({ ok: false, error: "Room is full." });
    }

    joinPlayer(socket, room, data.character, reply);
  });

  socket.on("player:update", (data = {}) => {
    const room = getPlayerRoom(socket.id);
    if (!room || !room.started) return;

    const player = room.players.get(socket.id);
    if (!player) return;

    player.x = clamp(Number(data.x) || 0, -100, 100);
    player.z = clamp(Number(data.z) || 0, -100, 100);
    player.rotation = clamp(Number(data.rotation) || 0, -Math.PI * 2, Math.PI * 2);

    socket.to(room.code).emit("player:updated", {
      id: socket.id,
      x: player.x,
      z: player.z,
      rotation: player.rotation
    });
  });

  socket.on("match:start", (reply = () => {}) => {
    const room = getPlayerRoom(socket.id);

    if (!room) {
      return reply({ ok: false, error: "Join a room first." });
    }

    if (room.started) {
      return reply({ ok: false, error: "Match already started." });
    }

    if (room.players.size < 2) {
      return reply({ ok: false, error: "At least 2 players are needed." });
    }

    room.started = true;
    io.to(room.code).emit("match:started", publicRoom(room));
    reply({ ok: true });
  });

  socket.on("disconnect", () => {
    const room = getPlayerRoom(socket.id);
    if (!room) return;

    room.players.delete(socket.id);

    io.to(room.code).emit("player:left", {
      id: socket.id,
      room: publicRoom(room)
    });

    if (room.players.size === 0) {
      rooms.delete(room.code);
    }
  });
});

function joinPlayer(socket, room, character, reply) {
  const player = {
    id: socket.id,
    character: cleanCharacter(character),
    team: room.mode === "teams" ? room.players.size % 2 : null,
    x: room.players.size * 3,
    z: 0,
    rotation: 0,
    hp: 100
  };

  room.players.set(socket.id, player);
  socket.join(room.code);

  reply({
    ok: true,
    room: publicRoom(room),
    playerId: socket.id
  });

  socket.to(room.code).emit("player:joined", {
    player: {
      id: player.id,
      character: player.character,
      team: player.team,
      x: player.x,
      z: player.z,
      hp: player.hp
    }
  });
}

function getPlayerRoom(playerId) {
  for (const room of rooms.values()) {
    if (room.players.has(playerId)) return room;
  }
  return null;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Cursed Showdown server running on port ${PORT}`);
});
