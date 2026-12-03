
/* =====================================================
   AETHRIX - FIREBASE REALTIME VERSION
   Authentication + Contacts + Realtime Chat
   Fixed Login + Registration + Profile Loading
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

const $ = selector => document.querySelector(selector);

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
let registrationInProgress = false;
let appStartedUid = null;

let navigationReady = false;
let messageFormReady = false;
let searchReady = false;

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

    authModule.onAuthStateChanged(auth, async user => {
        currentUser = user;

        if (!user) {
            currentProfile = null;
            appStartedUid = null;
            showAuth();
            return;
        }

        // Saat daftar, registerAccount yang akan menyimpan profil.
        // Ini mencegah callback Firebase berjalan terlalu cepat.
        if (registrationInProgress) {
            return;
        }

        await loadUserProfile(user);
    });
}

/* =====================================================
   PROFILE LOADING
===================================================== */

async function loadUserProfile(user) {
    if (!user) return;

    try {
        const profileRef = databaseRef(`users/${user.uid}`);
        const profileSnapshot = await firebaseModules.get(profileRef);

        let profile = profileSnapshot.exists()
            ? profileSnapshot.val()
            : null;

        // Jika profil belum ada, buat profil dasar otomatis.
        if (!profile) {
            const usernameFromEmail = (user.email || "")
                .split("@")[0]
                .replace(/[^a-zA-Z0-9_]/g, "")
                .slice(0, 20);

            profile = {
                uid: user.uid,
                username: usernameFromEmail || "User",
                bio: "",
                createdAt: Date.now()
            };

            try {
                await firebaseModules.set(profileRef, profile);
                console.log("Profil baru berhasil dibuat.");
            } catch (error) {
                console.warn("Gagal menyimpan profil utama:", error);
            }
        }

        currentProfile = {
            ...profile,
            uid: user.uid
        };

        // Simpan atau perbarui profil publik.
        try {
            await firebaseModules.set(
                databaseRef(`publicProfiles/${user.uid}`),
                {
                    uid: user.uid,
                    username: currentProfile.username || "User",
                    bio: currentProfile.bio || "",
                    online: true
                }
            );
        } catch (error) {
            console.warn("Gagal memperbarui profil publik:", error);
        }

        startApp();

    } catch (error) {
        console.error("Gagal memuat profil:", error);

        showAuth();

        showError(
            "authError",
            "Gagal mengambil profil akun. Periksa Firebase Database Rules."
        );
    }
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
   AUTHENTICATION DISPLAY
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
    currentMessages = [];
}

function setAuthMode(register) {
    isRegistering = register;

    const title = $("#authTitle");
    const description = $("#authDescription");
    const button = $("#authButton");
    const label = $("#authLabel");
    const switchDescription = $("#switchDescription");
    const switchAuth = $("#switchAuth");

    if (title) {
        title.textContent = register
            ? "Buat Akun Aethrix"
            : "Selamat Datang";
    }

    if (description) {
        description.textContent = register
            ? "Daftar untuk mulai menggunakan Aethrix."
            : "Masuk ke akun Aethrix kamu.";
    }

    if (button) {
        button.textContent = register ? "Daftar" : "Masuk";
    }

    if (label) {
        label.textContent = register ? "Daftar akun" : "Login";
    }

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

/* =====================================================
   REGISTER ACCOUNT
===================================================== */

async function registerAccount(event) {
    if (event) event.preventDefault();

    if (registrationInProgress) return;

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

    registrationInProgress = true;

    const button = $("#authButton");

    if (button) {
        button.disabled = true;
        button.textContent = "Mendaftarkan...";
    }

    let createdUser = null;
    let usernameReserved = false;

    try {
        const email = usernameEmail(username);

        // Buat akun Firebase Authentication.
        const credential =
            await firebaseModules.createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

        createdUser = credential.user;
        currentUser = createdUser;

        // Reservasi username.
        const usernameRef = databaseRef(
            `usernameIndex/${username.toLowerCase()}`
        );

        const reservation = await firebaseModules.runTransaction(
            usernameRef,
            currentData => {
                if (currentData === null) {
                    return {
                        uid: createdUser.uid
                    };
                }

                return;
            }
        );

        if (!reservation.committed) {
            throw new Error("USERNAME_TAKEN");
        }

        usernameReserved = true;

        // Buat profil utama.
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

        // Buat profil publik.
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

        console.log("Akun Aethrix berhasil dibuat.");

        // Tampilkan aplikasi setelah profil berhasil disimpan.
        startApp();

    } catch (error) {
        console.error("Registration error:", error);

        let message = "Pendaftaran gagal. Coba lagi.";

        if (error.message === "USERNAME_TAKEN") {
            message = "Username sudah digunakan.";
        } else if (error.code === "auth/email-already-in-use") {
            message = "Akun dengan username tersebut sudah terdaftar.";
        } else if (error.code === "auth/weak-password") {
            message = "Password terlalu lemah.";
        } else if (error.code === "auth/network-request-failed") {
            message = "Koneksi internet bermasalah.";
        } else if (
            error.code === "PERMISSION_DENIED" ||
            error.message?.includes("PERMISSION_DENIED")
        ) {
            message = "Izin Firebase ditolak. Periksa Database Rules.";
        }

        // Hapus username yang sudah direservasi jika pendaftaran gagal.
        if (usernameReserved && createdUser) {
            try {
                await firebaseModules.remove(
                    databaseRef(`usernameIndex/${username.toLowerCase()}`)
                );
            } catch (cleanupError) {
                console.warn("Gagal membersihkan username:", cleanupError);
            }
        }

        // Keluar dari akun yang gagal dibuat.
        if (createdUser && auth.currentUser?.uid === createdUser.uid) {
            try {
                await firebaseModules.signOut(auth);
            } catch (signOutError) {
                console.warn(signOutError);
            }
        }

        showError("authError", message);

    } finally {
        registrationInProgress = false;

        if (button) {
            button.disabled = false;
            button.textContent = isRegistering ? "Daftar" : "Masuk";
        }

        // Jika Firebase memicu callback setelah proses daftar selesai,
        // pastikan akun tetap diarahkan ke aplikasi.
        if (
            auth?.currentUser &&
            currentProfile &&
            auth.currentUser.uid === currentProfile.uid
        ) {
            startApp();
        }
    }
}

/* =====================================================
   LOGIN ACCOUNT
===================================================== */

async function loginAccount(event) {
    if (event) event.preventDefault();

    const username = $("#usernameInput")?.value.trim();
    const password = $("#passwordInput")?.value;

    hideError("authError");

    if (!username || !password) {
        showError("authError", "Masukkan username dan password.");
        return;
    }

    if (!USERNAME_REGEX.test(username)) {
        showError("authError", "Format username tidak valid.");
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

        // onAuthStateChanged akan memuat profil dan membuka aplikasi.

    } catch (error) {
        console.error("Login error:", error);

        let message = "Username atau password salah.";

        if (error.code === "auth/network-request-failed") {
            message = "Koneksi internet bermasalah.";
        } else if (error.code === "auth/too-many-requests") {
            message = "Terlalu banyak percobaan. Coba lagi nanti.";
        } else if (error.code === "auth/user-not-found") {
            message = "Akun tidak ditemukan.";
        } else if (error.code === "auth/invalid-credential") {
            message = "Username atau password salah.";
        }

        showError("authError", message);

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = isRegistering ? "Daftar" : "Masuk";
        }
    }
}

/* =====================================================
   LOGOUT
===================================================== */

async function logout() {
    try {
        if (currentUser) {
            try {
                await firebaseModules.update(
                    databaseRef(`publicProfiles/${currentUser.uid}`),
                    { online: false }
                );
            } catch (error) {
                console.warn("Gagal mengubah status online:", error);
            }
        }

        await firebaseModules.signOut(auth);

        currentProfile = null;
        currentUser = null;
        appStartedUid = null;

    } catch (error) {
        console.error(error);
        alert("Gagal keluar dari akun.");
    }
}

/* =====================================================
   APP STARTUP
===================================================== */

function startApp() {
    if (!currentUser || !currentProfile) return;

    // Jangan memasang semua listener berulang kali untuk akun yang sama.
    if (appStartedUid === currentUser.uid) {
        const authPage = $("#authPage");
        const mainApp = $("#mainApp");

        if (authPage) authPage.style.display = "none";
        if (mainApp) mainApp.style.display = "";

        return;
    }

    appStartedUid = currentUser.uid;

    const authPage = $("#authPage");
    const mainApp = $("#mainApp");

    if (authPage) authPage.style.display = "none";
    if (mainApp) mainApp.style.display = "";

    const username = currentProfile.username || "User";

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
    if (navigationReady) return;

    navigationReady = true;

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
   CONTACTS - NEW CHAT
===================================================== */

function setupNewChat() {
    $("#createChatButton")?.addEventListener(
        "click",
        openNewChatModal
    );

    $("#closeModal")?.addEventListener(
        "click",
        closeNewChatModal
    );

    $("#newChatForm")?.addEventListener(
        "submit",
        addContact
    );
}

function openNewChatModal() {
    const modal = $("#newChatModal");

    if (modal) {
        modal.style.display = "flex";
    }

    hideError("contactError");
}

function closeNewChatModal() {
    const modal = $("#newChatModal");

    if (modal) {
        modal.style.display = "none";
    }
}

async function addContact(event) {
    event.preventDefault();

    const username = $("#contactUsername")?.value.trim();

    hideError("contactError");

    if (!username) {
        showError("contactError", "Masukkan username.");
        return;
    }

    if (!USERNAME_REGEX.test(username)) {
        showError("contactError", "Format username tidak valid.");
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
            showError(
                "contactError",
                "Kamu tidak bisa menambahkan diri sendiri."
            );
            return;
        }

        const profile = await getDatabaseValue(
            `publicProfiles/${usernameData.uid}`
        );

        if (!profile) {
            showError(
                "contactError",
                "Profil pengguna tidak ditemukan."
            );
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

        if ($("#contactUsername")) {
            $("#contactUsername").value = "";
        }

        openChat(profile);

    } catch (error) {
        console.error(error);

        showError(
            "contactError",
            "Gagal menambahkan kontak. Periksa Rules Firebase."
        );
    }
}

/* =====================================================
   CONTACT LIST
===================================================== */

function setupChatList() {
    if (!currentUser) return;

    if (contactsListener) {
        contactsListener();
        contactsListener = null;
    }

    contactsListener = firebaseModules.onValue(
        databaseRef(`users/${currentUser.uid}/contacts`),

        snapshot => {
            renderChatList(snapshot.val() || {});
        },

        error => {
            console.error("Contacts listener:", error);
        }
    );

    if (!searchReady) {
        searchReady = true;

        $("#searchInput")?.addEventListener("input", event => {
            const query = event.target.value.toLowerCase();

            document.querySelectorAll(".chat-list-item").forEach(item => {
                item.style.display =
                    item.textContent.toLowerCase().includes(query)
                        ? ""
                        : "none";
            });
        });
    }
}

function renderChatList(contacts = null) {
    const list = $("#chatList");

    if (!list || contacts === null) return;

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
        <button
            class="chat-list-item"
            data-uid="${escapeHTML(contact.uid)}"
            type="button"
        >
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

                if (profile) {
                    openChat(profile);
                }
            } catch (error) {
                console.error("Gagal membuka kontak:", error);
            }
        });
    });
}

/* =====================================================
   CHAT
===================================================== */

async function openChat(profile) {
    if (!currentUser || !profile?.uid) return;

    selectedUser = profile;
    selectedChatId = getChatKey(currentUser.uid, profile.uid);

    const chatWindow = $("#chatWindow");
    const emptyChat = $("#emptyChat");
    const activeChat = $("#activeChat");

    if (emptyChat) {
        emptyChat.style.display = "none";
    }

    if (activeChat) {
        activeChat.style.display = "";
    }

    if (chatWindow) {
        chatWindow.style.display = "";
    }

    if ($("#conversationName")) {
        $("#conversationName").textContent = profile.username;
    }

    if ($("#conversationAvatar")) {
        $("#conversationAvatar").textContent =
            getInitial(profile.username);
    }

    if ($("#conversationStatus")) {
        $("#conversationStatus").textContent =
            profile.online ? "Online" : "Offline";
    }

    if ($("#informationName")) {
        $("#informationName").textContent = profile.username;
    }

    if ($("#informationUsername")) {
        $("#informationUsername").textContent =
            "@" + profile.username;
    }

    if ($("#informationBio")) {
        $("#informationBio").textContent =
            profile.bio || "Belum ada bio.";
    }

    if ($("#informationAvatar")) {
        $("#informationAvatar").textContent =
            getInitial(profile.username);
    }

    const activeChatId = selectedChatId;
    const chatRef = databaseRef(`chats/${activeChatId}`);

    try {
        const chatSnapshot = await firebaseModules.get(chatRef);

        // Pastikan pengguna belum berpindah chat saat proses berjalan.
        if (selectedChatId !== activeChatId) return;

        if (!chatSnapshot.exists()) {
            await firebaseModules.set(chatRef, {
                participants: {
                    [currentUser.uid]: true,
                    [profile.uid]: true
                },
                createdAt: Date.now()
            });
        }

        if (messageListener) {
            messageListener();
            messageListener = null;
        }

        messageListener = firebaseModules.onValue(
            databaseRef(`chats/${activeChatId}/messages`),

            snapshot => {
                if (selectedChatId !== activeChatId) return;

                const messages = snapshot.val() || {};

                currentMessages = Object.entries(messages).map(
                    ([id, message]) => ({
                        id,
                        ...message
                    })
                );

                currentMessages.sort(
                    (a, b) => a.time - b.time
                );

                renderMessages();
                markMessagesAsRead();
            },

            error => {
                console.error("Messages listener:", error);
            }
        );

    } catch (error) {
        console.error("Open chat error:", error);

        alert(
            "Tidak bisa membuka chat. Periksa Database Rules."
        );
    }
}

/* =====================================================
   RENDER MESSAGES
===================================================== */

function renderMessages() {
    const container = $("#messageContainer");

    if (!container) return;

    if (!currentMessages.length) {
        container.innerHTML = `
            <div class="empty-state">
                <p>
                    Mulai percakapan dengan
                    ${escapeHTML(selectedUser?.username || "pengguna")}.
                </p>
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
                        ${mine
                            ? (message.read ? " ✓✓" : " ✓")
                            : ""
                        }
                    </small>
                </div>
            </div>
        `;
    }).join("");

    container.scrollTop = container.scrollHeight;
}

/* =====================================================
   SEND MESSAGE
===================================================== */

async function sendMessage(event) {
    event.preventDefault();

    const input = $("#messageInput");
    const text = input?.value.trim();

    if (!text || !selectedUser || !selectedChatId) return;

    if (text.length > 5000) {
        alert("Pesan maksimal 5000 karakter.");
        return;
    }

    const chatId = selectedChatId;
    const recipient = selectedUser;

    input.value = "";

    try {
        const messageRef = firebaseModules.push(
            databaseRef(`chats/${chatId}/messages`)
        );

        await firebaseModules.set(messageRef, {
            from: currentUser.uid,
            to: recipient.uid,
            text,
            time: Date.now(),
            read: false
        });

    } catch (error) {
        console.error("Send message error:", error);

        alert(
            "Pesan gagal dikirim. Periksa koneksi dan Database Rules."
        );

        if (selectedChatId === chatId && input) {
            input.value = text;
        }
    }
}

/* =====================================================
   READ RECEIPTS
===================================================== */

async function markMessagesAsRead() {
    if (!selectedChatId || !currentUser) return;

    const chatId = selectedChatId;

    for (const message of currentMessages) {
        if (
            message.to === currentUser.uid &&
            message.read === false
        ) {
            try {
                await firebaseModules.update(
                    databaseRef(
                        `chats/${chatId}/messages/${message.id}`
                    ),
                    {
                        read: true
                    }
                );
            } catch (error) {
                console.warn("Read receipt:", error);
            }
        }
    }
}

/* =====================================================
   MESSAGE FORM + BACK BUTTON
===================================================== */

function setupMessageForm() {
    if (messageFormReady) return;

    messageFormReady = true;

    $("#messageForm")?.addEventListener(
        "submit",
        sendMessage
    );

    $("#backButton")?.addEventListener("click", () => {
        selectedUser = null;
        selectedChatId = null;
        currentMessages = [];

        if (messageListener) {
            messageListener();
            messageListener = null;
        }

        const activeChat = $("#activeChat");
        const emptyChat = $("#emptyChat");

        if (activeChat) {
            activeChat.style.display = "none";
        }

        if (emptyChat) {
            emptyChat.style.display = "";
        }

        renderChatList();
    });
}

/* =====================================================
   INFORMATION PANEL
===================================================== */

function setupInformationPanel() {
    $("#conversationInfoButton")?.addEventListener("click", () => {
        const panel = $("#informationPanel");

        if (panel) {
            panel.classList.add("active");
        }
    });

    $("#closeInformation")?.addEventListener("click", () => {
        const panel = $("#informationPanel");

        if (panel) {
            panel.classList.remove("active");
        }
    });
}

/* =====================================================
   AUTHENTICATION EVENTS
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

/* =====================================================
   START APPLICATION
===================================================== */

document.addEventListener("DOMContentLoaded", async () => {
    setupAuthentication();

    try {
        await initializeFirebase();
    } catch (error) {
        console.error(
            "Firebase initialization failed:",
            error
        );

        showError(
            "authError",
            "Gagal menghubungkan Firebase. Periksa konfigurasi dan koneksi internet."
        );
    }
});
