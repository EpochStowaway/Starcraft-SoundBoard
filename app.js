
// app.js

let library = {
    music: {},
    voices: {}
};

let currentFaction = "terran";

let musicPlayer = new Audio();
let musicQueue = [];
let lastMusicTrack = null;
let musicPlaying = false;

let voicePlayers = [];
let lastVoiceTrack = {};

let db;


// -------------------------
// DATABASE
// -------------------------

function openDatabase() {

    return new Promise((resolve, reject) => {

        const request = indexedDB.open(
            "StarCraftSoundboard",
            1
        );

        request.onupgradeneeded = event => {

            const database = event.target.result;

            database.createObjectStore("audio", {
                keyPath: "path"
            });

        };

        request.onsuccess = () => {

            db = request.result;
            resolve(db);

        };

        request.onerror = () => reject(request.error);

    });

}


function saveAudio(path, blob) {

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            "audio",
            "readwrite"
        );

        transaction.objectStore("audio").put({
            path,
            blob
        });

        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);

    });

}


function getAudio(path) {

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            "audio",
            "readonly"
        );

        const request = transaction
            .objectStore("audio")
            .get(path);

        request.onsuccess = () => {
            resolve(request.result?.blob || null);
        };

        request.onerror = () => reject(request.error);

    });

}


// -------------------------
// IMPORT ZIP
// -------------------------

document.getElementById("libraryImport")
    .addEventListener("change", async event => {

        const file = event.target.files[0];

        if (!file) return;

        const status = document.getElementById("importStatus");

        status.textContent = "Reading ZIP file...";

        try {

            const zip = await JSZip.loadAsync(file);

            const entries = Object.values(zip.files);

            let imported = 0;

            const extensions = [
                ".mp3", ".wav", ".ogg",
                ".m4a", ".aac"
            ];

            for (const entry of entries) {

                if (entry.dir) continue;

                const path = entry.name.replace(/\\/g, "/");

                if (!/^(music|voices)\//i.test(path)) continue;

                if (path.split("/").includes("..")) continue;

                if (!extensions.some(ext =>
                    path.toLowerCase().endsWith(ext)
                )) continue;

                const blob = await entry.async("blob");

                await saveAudio(path, blob);

                imported++;

                status.textContent =
                    `Importing audio... ${imported} files`;
            }

            await loadLibrary();

            status.textContent =
                `Successfully imported ${imported} audio files.`;

            renderUnits();
            updateMusicStatus();

        } catch (error) {

            console.error(error);

            status.textContent =
                "Import failed. Check the ZIP file.";

        }

        event.target.value = "";

    });


// -------------------------
// BUILD LIBRARY FROM DATABASE
// -------------------------

async function loadLibrary() {

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            "audio",
            "readonly"
        );

        const request = transaction
            .objectStore("audio")
            .getAll();

        request.onsuccess = () => {

            library = {
                music: {
                    terran: [],
                    protoss: [],
                    zerg: []
                },
                voices: {
                    terran: {},
                    protoss: {},
                    zerg: {}
                }
            };

            for (const item of request.result) {

                const parts = item.path.split("/");

                if (parts.length < 3) continue;

                const category = parts[0].toLowerCase();
                const faction = parts[1].toLowerCase();

                if (!library[category] ||
                    !library[category][faction]) continue;

                if (category === "music") {

                    library.music[faction].push(item.path);

                }

                if (category === "voices" && parts.length >= 4) {

                    const unit = parts[2].toLowerCase();

                    if (!library.voices[faction][unit]) {
                        library.voices[faction][unit] = [];
                    }

                    library.voices[faction][unit].push(item.path);

                }

            }

            resolve();

        };

        request.onerror = () => reject(request.error);

    });

}


// -------------------------
// AUDIO URL
// -------------------------

async function createAudioUrl(path) {

    const blob = await getAudio(path);

    if (!blob) {
        throw new Error("Audio file not found: " + path);
    }

    return URL.createObjectURL(blob);

}


// -------------------------
// FACTION SELECTION
// -------------------------

document.querySelectorAll(".faction").forEach(button => {

    button.addEventListener("click", () => {

        selectFaction(button.dataset.faction);

    });

});


function selectFaction(faction) {

    if (faction === currentFaction) return;

    stopMusic();

    musicPlayer.removeAttribute("src");
    musicPlayer.load();

    currentFaction = faction;

    document.body.dataset.faction = faction;

    document.querySelectorAll(".faction").forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.faction === faction
        );

    });

    musicQueue = [];
    lastMusicTrack = null;

    renderUnits();
    updateMusicStatus();

}


// -------------------------
// UNIT BUTTONS
// -------------------------

function formatName(name) {

    return name.split("-")
        .map(word =>
            word.charAt(0).toUpperCase() + word.slice(1)
        )
        .join(" ");

}


function renderUnits() {

    unitGrid.innerHTML = "";

    const units = library.voices[currentFaction] || {};

    const unitNames = Object.keys(units).sort();

    if (unitNames.length === 0) {

        unitGrid.textContent = "No unit audio imported.";

        return;
    }

    unitNames.forEach(unit => {

        const sounds = units[unit];

        const button = document.createElement("button");

        button.className = "unit-button";

        button.textContent =
            `${formatName(unit)} (${sounds.length})`;

        button.disabled = sounds.length === 0;

        button.addEventListener("click", () => {
            playRandomVoice(unit);
        });

        unitGrid.appendChild(button);

    });

}


// -------------------------
// RANDOM VOICE
// -------------------------

async function playRandomVoice(unit) {

    const sounds = library.voices[currentFaction][unit];

    if (!sounds || sounds.length === 0) return;

    const key = `${currentFaction}/${unit}`;

    let available = sounds.filter(
        sound => sound !== lastVoiceTrack[key]
    );

    if (available.length === 0) available = sounds;

    const sound = available[
        Math.floor(Math.random() * available.length)
    ];

    lastVoiceTrack[key] = sound;

    try {

        const url = await createAudioUrl(sound);

        const player = new Audio(url);

        player.volume =
            document.getElementById("voiceVolume").value / 100;

        voicePlayers.push(player);

        function cleanup() {

            voicePlayers = voicePlayers.filter(p => p !== player);

            URL.revokeObjectURL(url);

        }

        player.addEventListener("ended", cleanup, { once: true });
        player.addEventListener("error", cleanup, { once: true });

        await player.play();

    } catch (error) {

        console.error("Voice playback failed:", error);

    }

}


// -------------------------
// MUSIC SHUFFLE
// -------------------------

function shuffle(array) {

    const result = [...array];

    for (let i = result.length - 1; i > 0; i--) {

        const j = Math.floor(Math.random() * (i + 1));

        [result[i], result[j]] = [result[j], result[i]];

    }

    return result;

}


function buildMusicQueue() {

    musicQueue = shuffle(library.music[currentFaction] || []);

    if (
        musicQueue.length > 1 &&
        musicQueue[0] === lastMusicTrack
    ) {

        [musicQueue[0], musicQueue[1]] =
            [musicQueue[1], musicQueue[0]];

    }

}


function getNextTrack() {

    if (musicQueue.length === 0) buildMusicQueue();

    if (musicQueue.length === 0) return null;

    const track = musicQueue.shift();

    lastMusicTrack = track;

    return track;

}


async function playNextMusic() {

    const track = getNextTrack();

    if (!track) {

        musicPlaying = false;
        musicStatus.textContent = "No music imported.";

        return;

    }

    try {

        const url = await createAudioUrl(track);

        if (musicPlayer.src.startsWith("blob:")) {
            URL.revokeObjectURL(musicPlayer.src);
        }

        musicPlayer.src = url;

        musicPlayer.volume =
            document.getElementById("musicVolume").value / 100;

        musicPlayer.loop = false;

        await musicPlayer.play();

        musicPlaying = true;

        updateMusicStatus();

    } catch (error) {

        musicPlaying = false;

        console.error("Music playback failed:", error);

        musicStatus.textContent = "Could not play music.";

    }

}


musicPlayer.addEventListener("ended", () => {

    if (musicPlaying) playNextMusic();

});


document.getElementById("playMusic")
    .addEventListener("click", async () => {

        if (musicPlaying) return;

        if (musicPlayer.src && musicPlayer.paused) {

            try {
                await musicPlayer.play();
                musicPlaying = true;
                updateMusicStatus();
            } catch (error) {
                console.error(error);
            }

        } else {

            await playNextMusic();

        }

    });


document.getElementById("nextMusic")
    .addEventListener("click", async () => {

        musicPlayer.pause();

        musicPlaying = true;

        await playNextMusic();

    });


// -------------------------
// STOP AUDIO
// -------------------------

function stopMusic() {

    musicPlaying = false;

    musicPlayer.pause();
    musicPlayer.currentTime = 0;

    musicStatus.textContent = "Music stopped.";

}


function stopAllAudio() {

    stopMusic();

    voicePlayers.forEach(player => {

        player.pause();
        player.currentTime = 0;

        if (player.src.startsWith("blob:")) {
            URL.revokeObjectURL(player.src);
        }

    });

    voicePlayers = [];

}


document.getElementById("stopAll")
    .addEventListener("click", stopAllAudio);


// -------------------------
// VOLUME
// -------------------------

document.getElementById("musicVolume")
    .addEventListener("input", event => {

        musicPlayer.volume = event.target.value / 100;

    });


document.getElementById("voiceVolume")
    .addEventListener("input", event => {

        voicePlayers.forEach(player => {

            player.volume = event.target.value / 100;

        });

    });


// -------------------------
// STATUS
// -------------------------

function updateMusicStatus() {

    const tracks = library.music[currentFaction] || [];

    musicStatus.textContent =
        `${formatName(currentFaction)} · ${tracks.length} tracks available`;

}


// -------------------------
// INITIALIZE
// -------------------------

async function initialize() {

    try {

        await openDatabase();
        await loadLibrary();

        renderUnits();
        updateMusicStatus();

        document.getElementById("importStatus").textContent =
            "Library ready. Import a ZIP to add audio.";

    } catch (error) {

        console.error(error);

        document.getElementById("importStatus").textContent =
            "Could not initialize local storage.";

    }

    if ("serviceWorker" in navigator) {

        navigator.serviceWorker.register("./sw.js")
            .catch(console.error);

    }

}

initialize();
