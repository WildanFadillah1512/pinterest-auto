document.addEventListener('DOMContentLoaded', () => {
    // Load saved config
    chrome.storage.local.get(['savedConfig'], (result) => {
        if (result.savedConfig) {
            document.getElementById('boardName').value = result.savedConfig.boardName || '';
            document.getElementById('linkDest').value = result.savedConfig.link || '';
            document.getElementById('titleTemplate').value = result.savedConfig.titleTpl || '{filename}';
            document.getElementById('descTemplate').value = result.savedConfig.descTpl || '';
            document.getElementById('tags').value = result.savedConfig.tags || '';
        }
    });

    // Default time: now + 30 mins (rounded)
    const now = new Date();
    now.setMinutes(now.getMinutes() + 30);
    now.setSeconds(0);
    const localIso = new Date(now.getTime() - (now.getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
    document.getElementById('startTime').value = localIso;
});

document.getElementById('useSchedule').addEventListener('change', (e) => {
    document.getElementById('scheduleOptions').style.display = e.target.checked ? 'block' : 'none';
});

document.getElementById('fileUploadArea').addEventListener('click', function () {
    document.getElementById('fileInput').click();
});

document.getElementById('fileInput').addEventListener('change', function () {
    const count = this.files.length;
    document.getElementById('fileLabel').innerText = count > 0 ? `✅ ${count} Gambar Dipilih` : "Klik untuk pilih gambar";
    document.getElementById('fileLabel').style.fontWeight = "bold";
    document.getElementById('fileLabel').style.color = "#E60023";
});

// --- HELPER UNTUK MEMBULATKAN KE 30 MENIT ---
function roundToNext30Minutes(date) {
    const coeff = 1000 * 60 * 30; // 30 minutes in ms
    return new Date(Math.ceil(date.getTime() / coeff) * coeff);
}

document.getElementById('startBtn').addEventListener('click', async () => {
    const files = document.getElementById('fileInput').files;
    const logArea = document.getElementById('status-log');

    logArea.style.display = "block";
    logArea.innerText = "⏳ Memproses data gambar...";

    if (files.length === 0) { logArea.innerText = "⚠️ Error: Pilih gambar dulu!"; return; }
    if (!document.getElementById('boardName').value) { logArea.innerText = "⚠️ Error: Nama Board wajib diisi!"; return; }

    const config = {
        boardName: document.getElementById('boardName').value.trim(),
        createNewBoard: document.getElementById('createNewBoard').checked,
        link: document.getElementById('linkDest').value.trim(),
        titleTpl: document.getElementById('titleTemplate').value,
        descTpl: document.getElementById('descTemplate').value,
        tags: document.getElementById('tags').value
    };

    // LOGIKA JADWAL
    const useSchedule = document.getElementById('useSchedule').checked;
    let scheduledTime = new Date();
    let intervalMinutes = 30;

    if (useSchedule) {
        const dateInput = document.getElementById('startTime').value;
        if (!dateInput) {
            logArea.innerText = "⚠️ Error: Masukkan Waktu Mulai Jadwal!";
            return;
        }

        // Ambil input user dan BULATKAN ke 30 menit terdekat agar valid di Pinterest
        scheduledTime = new Date(dateInput);
        scheduledTime = roundToNext30Minutes(scheduledTime);

        intervalMinutes = parseInt(document.getElementById('scheduleInterval').value);
    }

    chrome.storage.local.set({ savedConfig: config });

    const queue = [];
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        try {
            const base64 = await toBase64(file);

            let item = {
                name: file.name.replace(/\.[^/.]+$/, ""),
                data: base64,
                type: file.type
            };

            if (useSchedule) {
                // Increment waktu untuk setiap item (termasuk item pertama jika perlu offset, tapi disini kita mulai dari scheduledTime)
                // Item pertama = scheduledTime. Item kedua = scheduledTime + interval
                const itemTime = new Date(scheduledTime.getTime() + (i * intervalMinutes * 60000));

                // Format Date: MM/DD/YYYY
                const mm = String(itemTime.getMonth() + 1).padStart(2, '0');
                const dd = String(itemTime.getDate()).padStart(2, '0');
                const yyyy = itemTime.getFullYear();
                const dateStr = `${mm}/${dd}/${yyyy}`;

                // Format Time: hh:mm AA (02:30 PM) -> PENTING: Pinterest suka 2 digit jam (01:00 PM bukan 1:00 PM)
                let hours = itemTime.getHours();
                const minutes = String(itemTime.getMinutes()).padStart(2, '0');
                const ampm = hours >= 12 ? 'PM' : 'AM';
                hours = hours % 12;
                hours = hours ? hours : 12; // jam 0 jadi 12
                const strHours = String(hours).padStart(2, '0'); // Paksa 2 digit (01, 02...)

                const timeStr = `${strHours}:${minutes} ${ampm}`;

                item.schedule = {
                    date: dateStr,
                    time: timeStr
                };
            }

            queue.push(item);

        } catch (e) { console.error(e); }
    }

    chrome.storage.local.set({
        uploadQueue: queue,
        uploadConfig: config,
        active: true,
        processMode: 'filling'
    }, () => {
        logArea.innerText = `🚀 Membuka Window Khusus...`;
        chrome.windows.create({
            url: "https://id.pinterest.com/pin-creation-tool/",
            type: "popup",
            width: 1000,
            height: 800,
            focused: true
        });
    });
});

document.getElementById('resetBtn').addEventListener('click', () => {
    chrome.storage.local.remove(['uploadQueue', 'active', 'processMode']);
    document.getElementById('status-log').innerText = "Data direset.";
});

const toBase64 = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = error => reject(error);
});