const API_URL = "https://script.google.com/macros/s/AKfycbyQz8AhSWSDbnh2K_JzSLD3HaSoScoqkYtQcrC_NhEGIsvHfcSE60xuc5ZvzRAbjBESuQ/exec";

let currentUser = null;
let equipmentList = [];
let transactionList = [];
let base64Buffer = {};
let html5QrCode = null;
let pendingQrEqCode = null;

window.addEventListener("DOMContentLoaded", () => {
  const urlParams = new URLSearchParams(window.location.search);
  const eqParam = urlParams.get("eq");
  if (eqParam) {
    pendingQrEqCode = eqParam.trim();
  }

  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const eqForm = document.getElementById("eq-form");
  const borrowForm = document.getElementById("borrow-form");
  const returnForm = document.getElementById("return-form");

  if (loginForm) loginForm.addEventListener("submit", handleLogin);
  if (registerForm) registerForm.addEventListener("submit", handleRegister);
  if (eqForm) eqForm.addEventListener("submit", handleSaveEquipment);
  if (borrowForm) borrowForm.addEventListener("submit", handleBorrowSubmit);
  if (returnForm) returnForm.addEventListener("submit", handleReturnSubmit);

  const savedUser = localStorage.getItem("it_equip_user");
  if (savedUser) {
    try {
      currentUser = JSON.parse(savedUser);
      initApp();
    } catch (_) {
      localStorage.removeItem("it_equip_user");
    }
  }
});

function setLoading(show, text = "กำลังประมวลผล...") {
  const loader = document.getElementById("loader");
  const loaderText = document.getElementById("loader-text");
  if (loaderText) loaderText.innerText = text;
  if (loader) loader.classList.toggle("hidden", !show);
}

async function callApi(payload) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error("HTTP Status " + response.status);
  }

  return await response.json();
}

function formatThaiDate(dateStr) {
  if (!dateStr || dateStr === "-") return "-";
  const cleanStr = String(dateStr).replace(/^'/, "");
  const parts = cleanStr.split("-");
  if (parts.length !== 3) return cleanStr;

  const months = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
  ];
  const day = parts[2].padStart(2, "0");
  const month = months[parseInt(parts[1], 10) - 1];
  const year = parseInt(parts[0], 10) + 543;
  if (!month || Number.isNaN(year)) return cleanStr;
  return `${day} ${month} ${year}`;
}

function isOverdue(dueDateStr, status) {
  if (status === "คืนแล้ว") return false;
  const cleanStr = String(dueDateStr).replace(/^'/, "");
  const due = new Date(cleanStr);
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today;
}

function switchAuthTab(tab) {
  document.getElementById("tab-login").classList.toggle("active", tab === "login");
  document.getElementById("tab-register").classList.toggle("active", tab === "register");
  document.getElementById("login-form").classList.toggle("hidden", tab !== "login");
  document.getElementById("register-form").classList.toggle("hidden", tab !== "register");
}

async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById("login-username").value.trim();
  const password = document.getElementById("login-password").value.trim();

  if (!username || !password) {
    alert("กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน");
    return;
  }

  setLoading(true, "กำลังเข้าสู่ระบบ...");
  try {
    const res = await callApi({ action: "login", username, password });
    if (res.status === "success") {
      currentUser = res.user;
      localStorage.setItem("it_equip_user", JSON.stringify(currentUser));
      initApp();
    } else {
      alert(res.message || "เข้าสู่ระบบไม่สำเร็จ");
    }
  } catch (err) {
    console.error(err);
    alert("ไม่สามารถเชื่อมต่อ Web App ได้ กรุณาตรวจสอบการ Deploy และสิทธิ์การเข้าถึง (Anyone)");
  } finally {
    setLoading(false);
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const fullName = document.getElementById("reg-fullname").value.trim();
  const username = document.getElementById("reg-username").value.trim();
  const password = document.getElementById("reg-password").value.trim();

  if (!fullName || !username || !password) {
    alert("กรุณากรอกข้อมูลให้ครบทุกช่อง");
    return;
  }

  setLoading(true, "กำลังสมัครสมาชิก...");
  try {
    const res = await callApi({ action: "register", fullName, username, password });
    alert(res.message || "ดำเนินการเสร็จสิ้น");
    if (res.status === "success") {
      switchAuthTab("login");
      document.getElementById("register-form").reset();
    }
  } catch (err) {
    console.error(err);
    alert("ไม่สามารถสมัครสมาชิกได้ กรุณาตรวจสอบการเชื่อมต่อ Web App หรือกด F12 ดู Console");
  } finally {
    setLoading(false);
  }
}

function handleLogout() {
  localStorage.removeItem("it_equip_user");
  currentUser = null;
  document.getElementById("app-section").classList.add("hidden");
  document.getElementById("auth-section").classList.remove("hidden");
}

async function initApp() {
  document.getElementById("auth-section").classList.add("hidden");
  document.getElementById("app-section").classList.remove("hidden");

  document.getElementById("display-fullname").innerText = currentUser.fullName;
  document.getElementById("display-role").innerText =
    currentUser.role === "admin" ? "ผู้ดูแลระบบ (Admin)" : "ผู้ใช้งานทั่วไป (User)";

  document.getElementById("btn-add-eq").classList.toggle("hidden", currentUser.role !== "admin");

  await loadAllData();

  if (pendingQrEqCode) {
    handleScannedCode(pendingQrEqCode);
    pendingQrEqCode = null;
  }
}

async function loadAllData() {
  setLoading(true, "กำลังโหลดข้อมูลครุภัณฑ์...");
  try {
    const res = await callApi({ action: "getData" });
    if (res.status === "success") {
      equipmentList = res.equipment || [];
      transactionList = res.transactions || [];
      updateStats();
      renderEquipment();
      renderTransactions();
    }
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(false);
  }
}

function updateStats() {
  document.getElementById("stat-total-items").innerText = equipmentList.length;
  const totalAvail = equipmentList.reduce((sum, item) => sum + Number(item.availableQty || 0), 0);
  document.getElementById("stat-available").innerText = totalAvail;

  let activeBorrow = 0;
  let overdueCount = 0;
  transactionList.forEach(tx => {
    if (tx.status !== "คืนแล้ว") {
      activeBorrow++;
      if (isOverdue(tx.dueDate, tx.status)) overdueCount++;
    }
  });

  document.getElementById("stat-borrowed").innerText = activeBorrow;
  document.getElementById("stat-overdue").innerText = overdueCount;
}

function switchMainTab(tab) {
  document.getElementById("nav-equipment").classList.toggle("active", tab === "equipment");
  document.getElementById("nav-transactions").classList.toggle("active", tab === "transactions");
  document.getElementById("view-equipment").classList.toggle("hidden", tab !== "equipment");
  document.getElementById("view-transactions").classList.toggle("hidden", tab !== "transactions");
}

function renderEquipment() {
  const keyword = document.getElementById("search-eq").value.toLowerCase();
  const category = document.getElementById("filter-category").value;
  const grid = document.getElementById("equipment-grid");

  const filtered = equipmentList.filter(item => {
    const matchText =
      String(item.eqCode || "").toLowerCase().includes(keyword) ||
      String(item.eqName || "").toLowerCase().includes(keyword) ||
      String(item.category || "").toLowerCase().includes(keyword);
    const matchCat = !category || item.category === category;
    return matchText && matchCat;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<p style="grid-column: 1/-1; text-align:center; color:#64748b; padding:40px;">ไม่พบรายการครุภัณฑ์</p>`;
    return;
  }

  grid.innerHTML = filtered.map(item => {
    const isAvail = Number(item.availableQty) > 0;
    const badgeClass = isAvail ? "badge-available" : "badge-borrowed";
    const badgeText = isAvail ? "ว่างพร้อมยืม" : "กำลังถูกยืมทั้งหมด";
    const imgSrc = item.imageUrl || "https://placehold.co/400x300/e2e8f0/475569?text=No+Image";

    const qrBtn = `
      <button type="button" class="btn btn-secondary btn-sm" onclick='openQrCodeModal(${JSON.stringify(item)})' title="ดู/พิมพ์ QR Code">
        <i class="fa-solid fa-qrcode"></i>
      </button>
    `;

    const adminButtons = currentUser.role === "admin"
      ? `
        ${qrBtn}
        <button type="button" class="btn btn-warning btn-sm" onclick='openEquipmentModal(${JSON.stringify(item)})' title="แก้ไข">
          <i class="fa-solid fa-pen"></i>
        </button>
        <button type="button" class="btn btn-danger btn-sm" onclick="handleDeleteEquipment('${item.eqId}')" title="ลบ">
          <i class="fa-solid fa-trash"></i>
        </button>
      `
      : qrBtn;

    return `
      <div class="eq-card">
        <div class="eq-img-wrapper">
          <img src="${imgSrc}" alt="${item.eqName}" onerror="this.src='https://placehold.co/400x300/e2e8f0/475569?text=No+Image'">
          <span class="eq-status-badge ${badgeClass}">${badgeText}</span>
        </div>
        <div class="eq-body">
          <span class="eq-code">${item.eqCode}</span>
          <h4 class="eq-title">${item.eqName}</h4>
          <p class="eq-cat"><i class="fa-solid fa-tag"></i> ${item.category}</p>
          <div class="eq-stock">
            <span>ทั้งหมด: <strong>${item.totalQty}</strong></span>
            <span>คงเหลือ: <strong style="color:${isAvail ? '#10b981' : '#ef4444'}">${item.availableQty}</strong></span>
          </div>
          <div class="eq-actions">
            <button type="button" class="btn btn-primary btn-sm" style="flex:1" ${!isAvail ? "disabled" : ""} onclick='openBorrowModal(${JSON.stringify(item)})'>
              <i class="fa-solid fa-hand-holding"></i> ยืมอุปกรณ์
            </button>
            ${adminButtons}
          </div>
        </div>
      </div>
    `;
  }).join("");
}

function renderTransactions() {
  const keyword = document.getElementById("search-tx").value.toLowerCase();
  const statusFilter = document.getElementById("filter-status").value;
  const tbody = document.getElementById("tx-tbody");

  const filtered = transactionList.filter(tx => {
    if (currentUser.role !== "admin" && tx.userId !== currentUser.userId) return false;

    const overdue = isOverdue(tx.dueDate, tx.status);
    const displayStatus = overdue ? "เกินกำหนด" : tx.status;

    const matchText =
      String(tx.userName || "").toLowerCase().includes(keyword) ||
      String(tx.eqName || "").toLowerCase().includes(keyword) ||
      String(tx.eqCode || "").toLowerCase().includes(keyword);
    const matchStatus = !statusFilter || displayStatus === statusFilter;

    return matchText && matchStatus;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:30px; color:#64748b;">ไม่มีประวัติการยืม-คืน</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(tx => {
    const overdue = isOverdue(tx.dueDate, tx.status);
    let badgeClass = "badge-borrowed";
    let statusLabel = tx.status;

    if (tx.status === "คืนแล้ว") {
      badgeClass = "badge-returned";
    } else if (overdue) {
      badgeClass = "badge-overdue";
      statusLabel = "เกินกำหนด";
    }

    const proofHtml = tx.imageProof
      ? `<img src="${tx.imageProof}" class="proof-thumb" onclick="viewFullImage('${tx.imageProof}')" title="คลิกเพื่อดูรูปใหญ่">`
      : `<span style="color:#94a3b8;">-</span>`;

    const returnDateDisplay = tx.status === "คืนแล้ว"
      ? `<div><small>กำหนด:</small> ${formatThaiDate(tx.dueDate)}</div><div style="color:#10b981;"><strong>คืนจริง:</strong> ${formatThaiDate(tx.returnDate)}</div>`
      : `<strong>${formatThaiDate(tx.dueDate)}</strong>`;

    const actionBtn = tx.status !== "คืนแล้ว"
      ? `<button type="button" class="btn btn-success btn-sm" onclick='openReturnModal(${JSON.stringify(tx)})'>
           <i class="fa-solid fa-rotate-left"></i> ${currentUser.role === "admin" ? "รับคืน" : "แจ้งคืน"}
         </button>`
      : `<span style="color:#10b981; font-size:0.82rem;"><i class="fa-solid fa-circle-check"></i> เสร็จสิ้น</span>`;

    return `
      <tr>
        <td><small>${tx.txId}</small></td>
        <td><strong>${tx.eqName}</strong><br><small style="color:#64748b;">${tx.eqCode}</small></td>
        <td>${tx.userName}</td>
        <td>${tx.qty}</td>
        <td>${formatThaiDate(tx.borrowDate)}</td>
        <td>${returnDateDisplay}</td>
        <td><span class="status-pill ${badgeClass}">${statusLabel}</span></td>
        <td>${proofHtml}</td>
        <td>${actionBtn}</td>
      </tr>
    `;
  }).join("");
}

async function openQrScannerModal() {
  if (typeof Html5Qrcode === "undefined") {
    alert("ไม่พบไลบรารีสแกน QR Code กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต");
    return;
  }

  document.getElementById("qr-scanner-modal").classList.remove("hidden");

  if (!html5QrCode) {
    html5QrCode = new Html5Qrcode("qr-reader");
  }

  try {
    await html5QrCode.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      (decodedText) => {
        closeQrScannerModal();
        handleScannedCode(decodedText);
      },
      () => {}
    );
  } catch (err) {
    console.error(err);
    alert("ไม่สามารถเปิดกล้องได้ กรุณาอนุญาตสิทธิ์การใช้กล้องในเบราว์เซอร์หรือเปิดผ่าน HTTPS / localhost");
    closeQrScannerModal();
  }
}

async function closeQrScannerModal() {
  document.getElementById("qr-scanner-modal").classList.add("hidden");
  if (html5QrCode && html5QrCode.isScanning) {
    try {
      await html5QrCode.stop();
    } catch (err) {
      console.error(err);
    }
  }
}

function handleScannedCode(rawValue) {
  let code = String(rawValue || "").trim();
  try {
    if (code.startsWith("http://") || code.startsWith("https://")) {
      const url = new URL(code);
      const eqParam = url.searchParams.get("eq");
      if (eqParam) code = eqParam.trim();
    }
  } catch (_) {}

  const matched = equipmentList.find(
    item => String(item.eqCode || "").toLowerCase() === code.toLowerCase()
  );

  if (!matched) {
    alert(`ไม่พบครุภัณฑ์รหัส "${code}" ในระบบ`);
    return;
  }

  if (Number(matched.availableQty) <= 0) {
    alert(`${matched.eqCode} - ${matched.eqName} ไม่มีจำนวนคงเหลือให้ยืมในขณะนี้`);
    return;
  }

  openBorrowModal(matched);
}

function openQrCodeModal(item) {
  const holder = document.getElementById("qr-code-canvas");
  holder.innerHTML = "";
  document.getElementById("qr-eq-label").innerText = `${item.eqCode} - ${item.eqName}`;

  const baseUrl = `${window.location.origin}${window.location.pathname}?eq=${encodeURIComponent(item.eqCode)}`;

  if (typeof QRCode !== "undefined") {
    new QRCode(holder, {
      text: baseUrl,
      width: 180,
      height: 180
    });
  }

  document.getElementById("qr-code-modal").classList.remove("hidden");
}

function printQrCode() {
  window.print();
}

function previewImage(input, previewId) {
  const file = input.files[0];
  const preview = document.getElementById(previewId);
  if (!file) {
    preview.classList.add("hidden");
    delete base64Buffer[previewId];
    return;
  }

  const reader = new FileReader();
  reader.onload = function (e) {
    preview.src = e.target.result;
    preview.classList.remove("hidden");
    base64Buffer[previewId] = e.target.result;
  };
  reader.readAsDataURL(file);
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function viewFullImage(url) {
  document.getElementById("full-image-view").src = url;
  document.getElementById("image-modal").classList.remove("hidden");
}

function openEquipmentModal(item = null) {
  delete base64Buffer["eq-preview"];
  document.getElementById("eq-img-file").value = "";
  const preview = document.getElementById("eq-preview");

  if (item) {
    document.getElementById("eq-modal-title").innerText = "แก้ไขข้อมูลครุภัณฑ์";
    document.getElementById("eq-id").value = item.eqId;
    document.getElementById("eq-code").value = item.eqCode;
    document.getElementById("eq-name").value = item.eqName;
    document.getElementById("eq-category").value = item.category;
    document.getElementById("eq-total").value = item.totalQty;
    document.getElementById("eq-img-url").value = item.imageUrl || "";
    if (item.imageUrl) {
      preview.src = item.imageUrl;
      preview.classList.remove("hidden");
    } else {
      preview.classList.add("hidden");
    }
  } else {
    document.getElementById("eq-modal-title").innerText = "เพิ่มครุภัณฑ์ใหม่";
    document.getElementById("eq-id").value = "";
    document.getElementById("eq-code").value = "";
    document.getElementById("eq-name").value = "";
    document.getElementById("eq-total").value = 1;
    document.getElementById("eq-img-url").value = "";
    preview.classList.add("hidden");
  }
  document.getElementById("eq-modal").classList.remove("hidden");
}

async function handleSaveEquipment(e) {
  e.preventDefault();
  const payload = {
    action: "saveEquipment",
    eqId: document.getElementById("eq-id").value,
    eqCode: document.getElementById("eq-code").value.trim(),
    eqName: document.getElementById("eq-name").value.trim(),
    category: document.getElementById("eq-category").value,
    totalQty: document.getElementById("eq-total").value,
    imageUrl: base64Buffer["eq-preview"] || document.getElementById("eq-img-url").value.trim()
  };

  setLoading(true, "กำลังบันทึกข้อมูลครุภัณฑ์...");
  try {
    const res = await callApi(payload);
    alert(res.message);
    if (res.status === "success") {
      closeModal("eq-modal");
      await loadAllData();
    }
  } catch (err) {
    console.error(err);
    alert("บันทึกข้อมูลครุภัณฑ์ไม่สำเร็จ");
  } finally {
    setLoading(false);
  }
}

async function handleDeleteEquipment(eqId) {
  if (!confirm("ยืนยันการลบรายการครุภัณฑ์นี้หรือไม่?")) return;
  setLoading(true, "กำลังลบรายการ...");
  try {
    const res = await callApi({ action: "deleteEquipment", eqId });
    alert(res.message);
    if (res.status === "success") await loadAllData();
  } catch (err) {
    console.error(err);
    alert("ลบรายการไม่สำเร็จ");
  } finally {
    setLoading(false);
  }
}

function openBorrowModal(item) {
  delete base64Buffer["borrow-preview"];
  document.getElementById("borrow-img-file").value = "";
  document.getElementById("borrow-preview").classList.add("hidden");

  document.getElementById("borrow-eq-id").value = item.eqId;
  document.getElementById("borrow-eq-name").innerText = `${item.eqCode} - ${item.eqName}`;
  document.getElementById("borrow-eq-avail").innerText = `คงเหลือ: ${item.availableQty} ชิ้น`;

  const qtyInput = document.getElementById("borrow-qty");
  qtyInput.max = item.availableQty;
  qtyInput.value = 1;

  const today = new Date().toISOString().split("T")[0];
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
  document.getElementById("borrow-date").value = today;
  document.getElementById("due-date").value = nextWeek;

  document.getElementById("borrow-modal").classList.remove("hidden");
}

async function handleBorrowSubmit(e) {
  e.preventDefault();
  const payload = {
    action: "borrowEquipment",
    userId: currentUser.userId,
    userName: currentUser.fullName,
    eqId: document.getElementById("borrow-eq-id").value,
    qty: document.getElementById("borrow-qty").value,
    borrowDate: document.getElementById("borrow-date").value,
    dueDate: document.getElementById("due-date").value,
    imageProof: base64Buffer["borrow-preview"] || ""
  };

  setLoading(true, "กำลังบันทึกการยืมอุปกรณ์...");
  try {
    const res = await callApi(payload);
    alert(res.message);
    if (res.status === "success") {
      closeModal("borrow-modal");
      await loadAllData();
    }
  } catch (err) {
    console.error(err);
    alert("บันทึกการยืมไม่สำเร็จ");
  } finally {
    setLoading(false);
  }
}

function openReturnModal(tx) {
  delete base64Buffer["return-preview"];
  document.getElementById("return-img-file").value = "";
  document.getElementById("return-preview").classList.add("hidden");

  document.getElementById("return-tx-id").value = tx.txId;
  document.getElementById("return-eq-name").innerText = `${tx.eqName} (${tx.qty} ชิ้น)`;
  document.getElementById("return-borrower").innerText = `ผู้ยืม: ${tx.userName}`;
  document.getElementById("return-date").value = new Date().toISOString().split("T")[0];

  document.getElementById("return-modal").classList.remove("hidden");
}

async function handleReturnSubmit(e) {
  e.preventDefault();
  const payload = {
    action: "returnEquipment",
    txId: document.getElementById("return-tx-id").value,
    returnDate: document.getElementById("return-date").value,
    imageProof: base64Buffer["return-preview"] || ""
  };

  setLoading(true, "กำลังบันทึกการคืนอุปกรณ์...");
  try {
    const res = await callApi(payload);
    alert(res.message);
    if (res.status === "success") {
      closeModal("return-modal");
      await loadAllData();
    }
  } catch (err) {
    console.error(err);
    alert("บันทึกการคืนไม่สำเร็จ");
  } finally {
    setLoading(false);
  }
}
