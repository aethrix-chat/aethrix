
/* =====================================================
   AETHRIX - FIREBASE REALTIME VERSION
   Authentication + Contacts + Realtime Chat
===================================================== */

const FIREBASE_CONFIG = {
    apiKey: "AIzaSyCsW0J3YdHzomr7t2xE7M4h25SmOq2Z59A",
    authDomain: "aethrix-14766.firebaseapp.com",
    databaseURL: "https://aethrix-14766-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "aethrix-14766",
    storageBucket: "aethrix-14766.firebasestorage.app",
    messagingSenderId: "1078370423867",
    appId: "1:1078370423867:web:084ce0293ae64433b6381e",
    measurementId: "G-T2HYSNLS1J"
};

const $ = (selector) => document.querySelector(selector);

let app;
let auth;
let db;
let firebaseModules = {};
let currentUser = null;
let currentProfile = null;
let selectedUser = null;
let selectedChatId = null;
let messageListener = null;
let contactsListener = null;
let currentMessages = [];
let currentPage = "chats";
let isRegistering = false;

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

/* =====================================================
   FIREBASE INITIALIZATION
===================================================== */

async function initializeFirebase() {
    const [
        appModule,
        authModule,
        databaseModule
    ] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js")
    ]);

    firebaseModules = {
        ...authModule,
        ...databaseModule
    };

    app = appModule.initializeApp(FIREBASE_CONFIG);
    auth = authModule.getAuth(app);
    db = databaseModule.getDatabase(app);

    console.log("Aethrix Firebase connected.");

    authModule.onAuthStateChanged(auth, async (user) => {
        currentUser = user;

        if (!user) {
            currentProfile = null;
            showAuth();
            return;
        }

        try {
            const profileSnapshot = await databaseModule.get(
                databaseModule.ref(db, `users/${user.uid}`)
            );

            if (!profileSnapshot.exists()) {
                await authModule.signOut(auth);
                showAuth();
                return;
            }

            currentProfile = profileSnapshot.val();
            startApp();
        } catch (error) {
            console.error(error);
            showAuth();
            showError("authError", "Gagal mengambil profil akun.");
        }
    });
}

/* =====================================================
   GENERAL HELPERS
===================================================== */

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function getInitial(name = "A") {
    return String(name).charAt(0).toUpperCase();
}

function formatTime(timestamp) {
    if (!timestamp) return "";

    return new Date(timestamp).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function showError(id, message) {
    const element = document.getElementById(id);
    if (!element) return;

    element.textContent = message;
    element.style.display = "block";
}

function hideError(id) {
    const element = document.getElementById(id);
    if (!element) return;

    element.textContent = "";
    element.style.display = "none";
}

function usernameEmail(username) {
    return `${username.toLowerCase()}@aethrix.app`;
}

function getChatKey(uid1, uid2) {
    return [uid1, uid2].sort().join("_");
}

function databaseRef(path) {
    return firebaseModules.ref(db, path);
}

async function getDatabaseValue(path) {
    const snapshot = await firebaseModules.get(databaseRef(path));
    return snapshot.exists() ? snapshot.val() : null;
}

/* =====================================================
   AUTHENTICATION
===================================================== */

function showAuth() {
    const authPage = $("#authPage");
    const mainApp = $("#mainApp");

    if (authPage) authPage.style.display = "";
    if (mainApp) mainApp.style.display = "none";

    if (contactsListener) {
        contactsListener();
        contactsListener = null;
    }

    if (messageListener) {
        messageListener();
        messageListener = null;
    }

    selectedUser = null;
    selectedChatId = null;
}

function setAuthMode(register) {
    isRegistering = register;

    const title = $("#authTitle");
    const description = $("#authDescription");
    const button = $("#authButton");
    const label = $("#authLabel");
    const switchDescription = $("#switchDescription");
    const switchAuth = $("#switchAuth");

    if (title) title.textContent = register ? "Buat Akun Aethrix" : "Selamat Datang";
    if (description) {
        description.textContent = register
            ? "Daftar untuk mulai menggunakan Aethrix."
            : "Masuk ke akun Aethrix kamu.";
    }

    if (button) button.textContent = register ? "Daftar" : "Masuk";
    if (label) label.textContent = register ? "Daftar akun" : "Login";

    if (switchDescription) {
        switchDescription.textContent = register
            ? "Sudah punya akun?"
            : "Belum punya akun?";
    }

    if (switchAuth) {
        switchAuth.textContent = register ? "Masuk" : "Daftar";
    }

    hideError("authError");
}

async function registerAccount(event) {
    if (event) event.preventDefault();

    const username = $("#usernameInput")?.value.trim();
    const password = $("#passwordInput")?.value;

    hideError("authError");

    if (!username || !password) {
        showError("authError", "Username dan password wajib diisi.");
        return;
    }

    if (!USERNAME_REGEX.test(username)) {
        showError(
            "authError",
            "Username harus 3-20 karakter, hanya huruf, angka, dan underscore."
        );
        return;
    }

    if (password.length < 6) {
        showError("authError", "Password minimal 6 karakter.");
        return;
    }

    const button = $("#authButton");
    if (button) {
        button.disabled = true;
        button.textContent = "Mendaftarkan...";
    }

    let createdUser = null;

    try {
        const email = usernameEmail(username);

        const credential =
            await firebaseModules.createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

        createdUser = credential.user;

        const usernameRef = databaseRef(
            `usernameIndex/${username.toLowerCase()}`
        );

        const reservation = await firebaseModules.runTransaction(
            usernameRef,
            currentData => {
                if (currentData === null) {
                    return { uid: createdUser.uid };
                }

                return;
            }
        );

        if (!reservation.committed) {
            await firebaseModules.deleteUser(createdUser);
            throw new Error("USERNAME_TAKEN");
        }

        const profile = {
            uid: createdUser.uid,
            username: username,
            bio: "",
            createdAt: Date.now()
        };

        await firebaseModules.set(
            databaseRef(`users/${createdUser.uid}`),
            profile
        );

        await firebaseModules.set(
            databaseRef(`publicProfiles/${createdUser.uid}`),
            {
                uid: createdUser.uid,
                username: username,
                bio: "",
                online: true
            }
        );

        currentProfile = profile;

    } catch (error) {
        console.error(error);

        let message = "Pendaftaran gagal. Coba lagi.";

        if (error.message === "USERNAME_TAKEN") {
            message = "Username sudah digunakan.";
        } else if (error.code === "auth/email-already-in-use") {
            message = "Akun dengan username tersebut sudah terdaftar.";
        } else if (error.code === "auth/weak-password") {
            message = "Password terlalu lemah.";
        } else if (error.code === "auth/network-request-failed") {
            message = "Koneksi internet bermasalah.";
        } else if (error.code === "PERMISSION_DENIED") {
            message = "Izin Firebase ditolak. Periksa Database Rules.";
        }

        showError("authError", message);

        if (createdUser && auth.currentUser?.uid === createdUser.uid) {
            try {
                await firebaseModules.signOut(auth);
            } catch (_) {}
        }
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = isRegistering ? "Daftar" : "Masuk";
        }
    }
}

async function loginAccount(event) {
    if (event) event.preventDefault();

    const username = $("#usernameInput")?.value.trim();
    const password = $("#passwordInput")?.value;

    hideError("authError");

    if (!username || !password) {
        showError("authError", "Masukkan username dan password.");
        return;
    }

    const button = $("#authButton");

    if (button) {
        button.disabled = true;
        button.textContent = "Memeriksa...";
    }

    try {
        const email = usernameEmail(username);

        await firebaseModules.signInWithEmailAndPassword(
            auth,
            email,
            password
        );

    } catch (error) {
        console.error(error);

        let message = "Username atau password salah.";

        if (error.code === "auth/network-request-failed") {
            message = "Koneksi internet bermasalah.";
        } else if (error.code === "auth/too-many-requests") {
            message = "Terlalu banyak percobaan. Coba lagi nanti.";
        }

        showError("authError", message);

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = isRegistering ? "Daftar" : "Masuk";
        }
    }
}

async function logout() {
    try {
        if (currentUser) {
            await firebaseModules.update(
                databaseRef(`publicProfiles/${currentUser.uid}`),
                { online: false }
            );
        }

        await firebaseModules.signOut(auth);
    } catch (error) {
        console.error(error);
        alert("Gagal keluar dari akun.");
    }
}

/* =====================================================
   APP STARTUP
===================================================== */

function startApp() {
    const authPage = $("#authPage");
    const mainApp = $("#mainApp");

    if (authPage) authPage.style.display = "none";
    if (mainApp) mainApp.style.display = "";

    const username = currentProfile?.username || "User";

    if ($("#sidebarUsername")) {
        $("#sidebarUsername").textContent = username;
    }

    if ($("#sidebarAvatar")) {
        $("#sidebarAvatar").textContent = getInitial(username);
    }

    setupNavigation();
    setupChatList();
    setupMessageForm();
    setupNewChat();
    setupInformationPanel();

    renderChatList();
    renderPage("chats");

    updateOnlineStatus(true);
}

async function updateOnlineStatus(online) {
    if (!currentUser) return;

    try {
        await firebaseModules.update(
            databaseRef(`publicProfiles/${currentUser.uid}`),
            { online }
        );
    } catch (error) {
        console.warn("Online status:", error);
    }
}

/* =====================================================
   NAVIGATION
===================================================== */

function setupNavigation() {
    document.querySelectorAll(".menu-item[data-page]").forEach(button => {
        button.addEventListener("click", () => {
            const page = button.dataset.page;
            renderPage(page);
        });
    });

    $("#logoutButton")?.addEventListener("click", logout);
}

function renderPage(page) {
    currentPage = page;

    document.querySelectorAll(".menu-item[data-page]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    const titles = {
        chats: "Pesan",
        contacts: "Kontak",
        stories: "Pembaruan",
        groups: "Grup",
        calls: "Panggilan",
        saved: "Pesan Tersimpan",
        archived: "Diarsipkan",
        settings: "Pengaturan",
        profile: "Profil"
    };

    if ($("#pageTitle")) {
        $("#pageTitle").textContent = titles[page] || "Aethrix";
    }

    const mainContent = $("#mainContent");

    if (mainContent && page !== "chats") {
        mainContent.innerHTML = `
            <div class="empty-state">
                <h2>${escapeHTML(titles[page] || "Aethrix")}</h2>
                <p>Fitur ini akan tersedia pada tahap pengembangan berikutnya.</p>
            </div>
        `;
    }

    const chatPanel = $("#chatListPanel");
    const chatWindow = $("#chatWindow");

    if (page === "chats") {
        if (chatPanel) chatPanel.style.display = "";
        if (chatWindow) chatWindow.style.display = "";
        renderChatList();
    } else {
        if (chatPanel) chatPanel.style.display = "none";
        if (chatWindow) chatWindow.style.display = "none";
    }
}

/* =====================================================
   CONTACTS
===================================================== */

function setupNewChat() {
    $("#createChatButton")?.addEventListener("click", openNewChatModal);
    $("#closeModal")?.addEventListener("click", closeNewChatModal);

    $("#newChatForm")?.addEventListener("submit", addContact);
}

function openNewChatModal() {
    const modal = $("#newChatModal");
    if (modal) modal.style.display = "flex";

    hideError("contactError");
}

function closeNewChatModal() {
    const modal = $("#newChatModal");
    if (modal) modal.style.display = "none";
}

async function addContact(event) {
    event.preventDefault();

    const username = $("#contactUsername")?.value.trim();

    hideError("contactError");

    if (!username) {
        showError("contactError", "Masukkan username.");
        return;
    }

    try {
        const usernameData = await getDatabaseValue(
            `usernameIndex/${username.toLowerCase()}`
        );

        if (!usernameData?.uid) {
            showError("contactError", "Akun tidak ditemukan.");
            return;
        }

        if (usernameData.uid === currentUser.uid) {
            showError("contactError", "Kamu tidak bisa menambahkan diri sendiri.");
            return;
        }

        const profile = await getDatabaseValue(
            `publicProfiles/${usernameData.uid}`
        );

        if (!profile) {
            showError("contactError", "Profil pengguna tidak ditemukan.");
            return;
        }

        await firebaseModules.set(
            databaseRef(
                `users/${currentUser.uid}/contacts/${usernameData.uid}`
            ),
            {
                uid: usernameData.uid,
                username: profile.username,
                addedAt: Date.now()
            }
        );

        closeNewChatModal();
        $("#contactUsername").value = "";

        openChat(profile);

    } catch (error) {
        console.error(error);
        showError("contactError", "Gagal menambahkan kontak. Periksa Rules Firebase.");
    }
}

function setupChatList() {
    if (!currentUser) return;

    if (contactsListener) contactsListener();

    contactsListener = firebaseModules.onValue(
        databaseRef(`users/${currentUser.uid}/contacts`),
        snapshot => {
            renderChatList(snapshot.val() || {});
        },
        error => console.error("Contacts listener:", error)
    );

    $("#searchInput")?.addEventListener("input", event => {
        const query = event.target.value.toLowerCase();

        document.querySelectorAll(".chat-list-item").forEach(item => {
            item.style.display = item.textContent.toLowerCase().includes(query)
                ? ""
                : "none";
        });
    });
}

function renderChatList(contacts = null) {
    const list = $("#chatList");
    if (!list) return;

    if (contacts === null) return;

    const entries = Object.values(contacts);

    if (!entries.length) {
        list.innerHTML = `
            <div class="empty-state">
                <p>Belum ada kontak.</p>
                <p>Tekan tombol buat chat untuk memulai.</p>
            </div>
        `;
        return;
    }

    list.innerHTML = entries.map(contact => `
        <button class="chat-list-item"
            data-uid="${escapeHTML(contact.uid)}"
            type="button">
            <div class="avatar">
                ${escapeHTML(getInitial(contact.username))}
            </div>
            <div class="chat-list-details">
                <strong>${escapeHTML(contact.username)}</strong>
                <p>Mulai percakapan</p>
            </div>
        </button>
    `).join("");

    list.querySelectorAll(".chat-list-item").forEach(item => {
        item.addEventListener("click", async () => {
            const uid = item.dataset.uid;

            try {
                const profile = await getDatabaseValue(
                    `publicProfiles/${uid}`
                );

                if (profile) openChat(profile);
            } catch (error) {
                console.error(error);
            }
        });
    });
}

/* =====================================================
   CHAT
===================================================== */

async function openChat(profile) {
    selectedUser = profile;
    selectedChatId = getChatKey(currentUser.uid, profile.uid);

    const chatWindow = $("#chatWindow");
    const emptyChat = $("#emptyChat");
    const activeChat = $("#activeChat");

    if (emptyChat) emptyChat.style.display = "none";
    if (activeChat) activeChat.style.display = "";
    if (chatWindow) chatWindow.style.display = "";

    if ($("#conversationName")) {
        $("#conversationName").textContent = profile.username;
    }

    if ($("#conversationAvatar")) {
        $("#conversationAvatar").textContent = getInitial(profile.username);
    }

    if ($("#conversationStatus")) {
        $("#conversationStatus").textContent = profile.online
            ? "Online"
            : "Offline";
    }

    if ($("#informationName")) {
        $("#informationName").textContent = profile.username;
    }

    if ($("#informationUsername")) {
        $("#informationUsername").textContent = "@" + profile.username;
    }

    if ($("#informationBio")) {
        $("#informationBio").textContent = profile.bio || "Belum ada bio.";
    }

    if ($("#informationAvatar")) {
        $("#informationAvatar").textContent = getInitial(profile.username);
    }

    const chatRef = databaseRef(`chats/${selectedChatId}`);

    try {
        const chatSnapshot = await firebaseModules.get(chatRef);

        if (!chatSnapshot.exists()) {
            await firebaseModules.set(chatRef, {
                participants: {
                    [currentUser.uid]: true,
                    [profile.uid]: true
                },
                createdAt: Date.now()
            });
        }

        if (messageListener) messageListener();

        messageListener = firebaseModules.onValue(
            databaseRef(`chats/${selectedChatId}/messages`),
            snapshot => {
                const messages = snapshot.val() || {};

                currentMessages = Object.entries(messages).map(
                    ([id, message]) => ({ id, ...message })
                );

                currentMessages.sort((a, b) => a.time - b.time);

                renderMessages();
                markMessagesAsRead();
            },
            error => console.error("Messages listener:", error)
        );

    } catch (error) {
        console.error(error);
        alert("Tidak bisa membuka chat. Periksa Database Rules.");
    }
}

function renderMessages() {
    const container = $("#messageContainer");
    if (!container) return;

    if (!currentMessages.length) {
        container.innerHTML = `
            <div class="empty-state">
                <p>Mulai percakapan dengan ${escapeHTML(selectedUser.username)}.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = currentMessages.map(message => {
        const mine = message.from === currentUser.uid;

        return `
            <div class="message ${mine ? "sent" : "received"}">
                <div class="message-bubble">
                    <p>${escapeHTML(message.text)}</p>
                    <small>
                        ${formatTime(message.time)}
                        ${mine ? (message.read ? " ✓✓" : " ✓") : ""}
                    </small>
                </div>
            </div>
        `;
    }).join("");

    container.scrollTop = container.scrollHeight;
}

async function sendMessage(event) {
    event.preventDefault();

    const input = $("#messageInput");
    const text = input?.value.trim();

    if (!text || !selectedUser || !selectedChatId) return;

    if (text.length > 5000) {
        alert("Pesan maksimal 5000 karakter.");
        return;
    }

    input.value = "";

    try {
        const messageRef = firebaseModules.push(
            databaseRef(`chats/${selectedChatId}/messages`)
        );

        await firebaseModules.set(messageRef, {
            from: currentUser.uid,
            to: selectedUser.uid,
            text,
            time: Date.now(),
            read: false
        });

    } catch (error) {
        console.error(error);
        alert("Pesan gagal dikirim. Periksa koneksi dan Database Rules.");
        input.value = text;
    }
}

async function markMessagesAsRead() {
    if (!selectedChatId) return;

    for (const message of currentMessages) {
        if (
            message.to === currentUser.uid &&
            message.read === false
        ) {
            try {
                await firebaseModules.update(
                    databaseRef(
                        `chats/${selectedChatId}/messages/${message.id}`
                    ),
                    { read: true }
                );
            } catch (error) {
                console.warn("Read receipt:", error);
            }
        }
    }
}

function setupMessageForm() {
    $("#messageForm")?.addEventListener("submit", sendMessage);

    $("#backButton")?.addEventListener("click", () => {
        selectedUser = null;
        selectedChatId = null;

        if (messageListener) {
            messageListener();
            messageListener = null;
        }

        const activeChat = $("#activeChat");
        const emptyChat = $("#emptyChat");

        if (activeChat) activeChat.style.display = "none";
        if (emptyChat) emptyChat.style.display = "";

        renderChatList();
    });
}

/* =====================================================
   INFORMATION PANEL
===================================================== */

function setupInformationPanel() {
    $("#conversationInfoButton")?.addEventListener("click", () => {
        const panel = $("#informationPanel");
        if (panel) panel.classList.add("active");
    });

    $("#closeInformation")?.addEventListener("click", () => {
        const panel = $("#informationPanel");
        if (panel) panel.classList.remove("active");
    });
}

/* =====================================================
   START
===================================================== */

function setupAuthentication() {
    $("#authForm")?.addEventListener("submit", event => {
        if (isRegistering) {
            registerAccount(event);
        } else {
            loginAccount(event);
        }
    });

    $("#switchAuth")?.addEventListener("click", () => {
        setAuthMode(!isRegistering);
    });

    setAuthMode(false);
}

document.addEventListener("DOMContentLoaded", async () => {
    setupAuthentication();

    try {
        await initializeFirebase();
    } catch (error) {
        console.error("Firebase initialization failed:", error);
        showError(
            "authError",
            "Gagal menghubungkan Firebase. Periksa konfigurasi dan koneksi internet."
        );
    }
});
