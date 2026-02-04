// --- UTILITIES ---
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function log(msg) {
    console.log(`%c[PinAuto] ${msg}`, "color: #fff; background: #E60023; padding: 2px 5px; border-radius: 3px; font-weight: bold;");
}

setInterval(() => { console.debug("Ping..."); }, 5000);

async function ensureFocus() {
    if (!document.hasFocus()) {
        try { window.focus(); } catch (e) { }
        await sleep(200);
    }
}

async function waitFor(selector, timeout = 10000) {
    return new Promise((resolve) => {
        const interval = setInterval(() => {
            const el = document.querySelector(selector);
            if (el) {
                clearInterval(interval);
                resolve(el);
            }
        }, 500);
        setTimeout(() => { clearInterval(interval); resolve(null); }, timeout);
    });
}

// --- CORE: SIMULASI INPUT REACT YANG KUAT ---
function setReactInputValue(input, value) {
    if (!input) return;

    // 1. Focus
    input.focus();
    input.click();

    // 2. Set Value via Native Prototype (Bypass React Wrapper)
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    nativeInputValueSetter.call(input, value);

    // 3. Dispatch Events
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    // 4. Blur (optional, sometimes helps)
    // input.blur(); 
}

// --- FUNGSI BANTUAN ISI DATA ---

async function fillDescriptionDraftJS(text) {
    const editor = document.querySelector('.public-DraftEditor-content');
    if (editor) {
        editor.focus();
        await sleep(300);
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, text);
        await sleep(200);
        return true;
    }
    return false;
}

async function fillTagsForce(tagsString) {
    if (!tagsString) return;
    const tags = tagsString.split(",").map(t => t.trim()).filter(t => t.length > 0);
    const input = document.querySelector("#combobox-storyboard-interest-tags");
    if (!input) return;

    for (const tag of tags) {
        input.click();
        await sleep(300);
        document.execCommand('insertText', false, tag);
        await sleep(800);
        // Tekan Enter
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', keyCode: 13, which: 13 }));
        await sleep(500);
    }
    document.body.click(); // Close dropdown
}

// --- FUNGSI SCHEDULE FIX ---
async function fillSchedule(dateStr, timeStr) {
    // 1. Aktifkan Toggle
    const toggle = document.getElementById("pin-draft-switch-group");
    if (toggle && !toggle.checked) {
        log("🕒 Mengaktifkan Toggle Schedule...");
        toggle.click();
        await sleep(2000); // Tunggu animasi muncul
    }

    // 2. Isi TANGGAL
    const dateInput = document.querySelector('input[id*="pin-draft-schedule-date-field"]');
    if (dateInput) {
        log(`📅 Mengisi Tanggal: ${dateStr}`);
        setReactInputValue(dateInput, dateStr);
        await sleep(500);
        // Konfirmasi dengan Enter (Penting untuk menutup Datepicker)
        dateInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', keyCode: 13, which: 13 }));
        await sleep(1000);
    } else {
        log("❌ Gagal menemukan input Tanggal");
    }

    // 3. Isi WAKTU (Bagian Kritis)
    const timeInput = document.querySelector('input[id*="pin-draft-schedule-time-field"]');
    if (timeInput) {
        log(`⏰ Mengisi Waktu: ${timeStr}`);

        // Klik agar dropdown siap
        timeInput.click();
        await sleep(500);

        // Isi nilai (misal "02:30 PM")
        // Karena popup.js sudah membulatkan ke 30 menit, string ini pasti cocok dengan dropdown
        setReactInputValue(timeInput, timeStr);
        await sleep(1000); // Tunggu filter dropdown bekerja

        // TEKAN ENTER untuk memilih opsi pertama yang cocok di dropdown
        // Ini lebih aman daripada mencari elemen <div> dropdown yang ID-nya acak
        timeInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', keyCode: 13, which: 13 }));

        await sleep(500);
        // Klik body untuk menutup dropdown jika masih nyangkut
        document.body.click();
    } else {
        log("❌ Gagal menemukan input Waktu");
    }
}

async function forceClickButton(btn) {
    if (!btn) return;
    btn.removeAttribute('disabled');
    btn.scrollIntoView({ behavior: 'auto', block: 'center' });
    await sleep(500);
    btn.click();
}

// ==========================================
// --- FASE 1: FILLING ---
// ==========================================
async function runFillingPhase(data) {
    const queue = data.uploadQueue;
    const config = data.uploadConfig;

    if (!queue || queue.length === 0) {
        log("⚠️ Queue kosong. Pindah ke Publishing...");
        chrome.storage.local.set({ processMode: 'publishing' }, () => window.location.reload());
        return;
    }

    const currentImage = queue[0];
    log(`📝 Start: ${currentImage.name} (Sisa: ${queue.length})`);

    // 1. Upload
    const fileInput = await waitFor("#storyboard-upload-input", 10000);
    if (!fileInput) { log("❌ Upload input missing reload.."); window.location.reload(); return; }

    const res = await fetch(currentImage.data);
    const blob = await res.blob();
    const fileObj = new File([blob], currentImage.name + ".png", { type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(fileObj);
    fileInput.files = dt.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));

    await sleep(6000);

    // 2. Isi Text
    await ensureFocus();

    // Title
    const titleInput = await waitFor("#storyboard-selector-title", 5000);
    if (titleInput) setReactInputValue(titleInput, config.titleTpl.replace(/{filename}/g, currentImage.name));

    // Desc
    if (config.descTpl) await fillDescriptionDraftJS(config.descTpl.replace(/{filename}/g, currentImage.name));

    // Link
    if (config.link) {
        const linkInput = await waitFor("#WebsiteField", 3000);
        if (linkInput) setReactInputValue(linkInput, config.link);
    }

    // Tags
    if (config.tags) await fillTagsForce(config.tags);

    // 3. JADWAL (Schedule) - Dijalankan sebelum pilih Board
    if (currentImage.schedule) {
        await fillSchedule(currentImage.schedule.date, currentImage.schedule.time);
        await sleep(2000);
    }

    // 4. Pilih Board
    const dropdown = document.querySelector("[data-test-id='board-dropdown-select-button']");
    if (dropdown) {
        dropdown.click();
        await sleep(1500);
        const searchBox = document.querySelector("[data-test-id='search-boards-field-container'] input");
        if (searchBox) {
            setReactInputValue(searchBox, config.boardName);
            await sleep(2500); // Tunggu search

            // Pilih hasil pertama
            const firstResult = document.querySelector("[data-test-id^='board-row-']");
            if (firstResult) {
                firstResult.click();
            } else {
                // Jika board baru (opsional logic create board bisa ditaruh sini)
                document.body.click();
            }
        }
    }

    log("💾 Menunggu Auto-Save (8 detik)...");
    await sleep(8000);

    // Update Queue
    queue.shift();

    if (queue.length > 0) {
        log(`🔄 Lanjut gambar berikutnya...`);
        chrome.storage.local.set({ uploadQueue: queue }, () => {
            window.location.reload();
        });
    } else {
        log("✅ Filling Selesai. Mode: PUBLISHING");
        chrome.storage.local.set({ uploadQueue: [], processMode: 'publishing' }, () => {
            window.location.reload();
        });
    }
}

// ==========================================
// --- FASE 2: PUBLISHING ---
// ==========================================
async function runPublishingPhase() {
    log("🚀 FASE PUBLISHING...");
    await sleep(8000); // Tunggu loading list draft

    // Selector draft item
    const draftItems = document.querySelectorAll("[data-test-id^='pinDraft-']");

    if (draftItems.length === 0) {
        log("🎉 TIDAK ADA DRAFT. SELESAI!");
        chrome.storage.local.set({ active: false, processMode: 'done' });
        console.log("ALL DONE");
        return;
    }

    log(`🔍 Mengklik draft pertama dari ${draftItems.length}...`);
    const firstDraft = draftItems[0];

    // Klik area yang aman (div pembungkus)
    firstDraft.click();
    await sleep(5000);

    // Cari tombol Publish atau Schedule
    // Tombol biasanya ada di footer navigasi
    const navDone = document.querySelector("[data-test-id='storyboard-creation-nav-done']");
    let btn = null;

    if (navDone) {
        btn = navDone.querySelector("button");
    }

    // Fallback cari tombol merah
    if (!btn) {
        btn = document.querySelector("button[style*='background-color: rgb(230, 0, 35)']") ||
            document.querySelector("button.red");
    }

    if (btn && !btn.disabled) {
        const txt = btn.innerText;
        log(`🔥 KLIK TOMBOL: ${txt}`);
        await forceClickButton(btn);

        await sleep(2000);
        // Kadang butuh konfirmasi kedua?
        if (document.body.contains(btn)) {
            await forceClickButton(btn);
        }

        log("⏳ Uploading/Scheduling (Wait 20s)...");
        await sleep(20000);

        log("🔄 Reloading...");
        window.location.reload();
    } else {
        log("❌ Tombol Publish/Schedule tidak aktif/ketemu.");
        // Coba reload jaga-jaga stuck
        setTimeout(() => window.location.reload(), 10000);
    }
}

// --- MAIN ---
async function main() {
    const data = await chrome.storage.local.get(['uploadQueue', 'uploadConfig', 'active', 'processMode']);
    if (!data.active) return;

    if (data.processMode === 'filling') {
        await runFillingPhase(data);
    } else if (data.processMode === 'publishing') {
        await runPublishingPhase();
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", main);
} else {
    main();
}