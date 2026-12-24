// =========================================================================
// ตั้งค่า URL ของ Google Apps Script Web App (หากยังไม่ได้ตั้งค่า ให้ปล่อยว่างไว้ ระบบจะใช้ localStorage ชั่วคราว)
// =========================================================================
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbxXUnJL8jz6FqtXNAenEpIKgr4_JNKco-d2xnujq2Uv9JpGBg8WQCo2h1KrveEx9vc-qQ/exec"; 
const PASS_PERCENT = 80;
const PASS_SCORE = 16; // 80% จาก 20 ข้อ

let allQuestions = [];
let currentMode = ""; // "pre" หรือ "post"
let currentStudent = null;

// โหลดคลังข้อสอบจาก questions.json
async function loadQuestions() {
  try {
    const res = await fetch("questions.json");
    allQuestions = await res.json();
  } catch (err) {
    Swal.fire("ผิดพลาด", "ไม่สามารถโหลดไฟล์ข้อสอบ questions.json ได้", "error");
  }
}

// ดึงประวัติการสอบ (รองรับทั้ง Google Sheets API และ localStorage)
async function fetchStudentStatus(studentId) {
  if (GAS_API_URL) {
    const res = await fetch(`${GAS_API_URL}?action=getStatus&studentId=${encodeURIComponent(studentId)}`);
    return await res.json();
  }
  const db = JSON.parse(localStorage.getItem("ai_exam_2569_db") || "{}");
  return db[studentId] || { preDone: false, preScore: null, postDone: false, postScore: null, postPassed: false };
}

// บันทึกคะแนนการสอบ
async function saveExamResult(payload) {
  if (GAS_API_URL) {
    const res = await fetch(GAS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    return await res.json();
  }
  const db = JSON.parse(localStorage.getItem("ai_exam_2569_db") || "{}");
  const record = db[payload.studentId] || { preDone: false, preScore: null, postDone: false, postScore: null, postPassed: false };
  record.fullName = payload.fullName;
  record.learningCenter = payload.learningCenter;

  if (payload.mode === "pre") {
    record.preDone = true;
    record.preScore = payload.score;
  } else {
    record.postDone = true;
    record.postScore = payload.score;
    record.postPassed = payload.passed;
  }
  db[payload.studentId] = record;
  localStorage.setItem("ai_exam_2569_db", JSON.stringify(db));
  return { status: "success" };
}

function updateSelectionUI(status) {
  const preText = document.getElementById("preStatusText");
  const postText = document.getElementById("postStatusText");
  const btnPre = document.getElementById("btnStartPre");
  const btnPost = document.getElementById("btnStartPost");

  if (status.preDone) {
    preText.className = "small fw-semibold text-success mb-3";
    preText.innerHTML = `<i class="fa-solid fa-circle-check me-1"></i>ทำแล้ว (ได้ ${status.preScore}/20 คะแนน)`;
    btnPre.disabled = true;
    btnPre.textContent = "ทำแบบทดสอบก่อนเรียนเรียบร้อยแล้ว";

    btnPost.disabled = false;
    if (status.postDone && status.postPassed) {
      postText.className = "small fw-semibold text-success mb-3";
      postText.innerHTML = `<i class="fa-solid fa-award me-1"></i>ผ่านเกณฑ์แล้ว (${status.postScore}/20 คะแนน | รอรับเกียรติบัตร)`;
      btnPost.innerHTML = `<i class="fa-solid fa-rotate-right me-1"></i> ทำหลังเรียนอีกครั้ง`;
    } else if (status.postDone && !status.postPassed) {
      postText.className = "small fw-semibold text-warning mb-3";
      postText.innerHTML = `<i class="fa-solid fa-triangle-exclamation me-1"></i>ยังไม่ผ่านเกณฑ์ (${status.postScore}/20 คะแนน) สามารถสอบใหม่ได้`;
      btnPost.innerHTML = `<i class="fa-solid fa-pen-to-square me-1"></i> สอบหลังเรียนใหม่อีกครั้ง`;
    } else {
      postText.className = "small fw-semibold text-primary mb-3";
      postText.innerHTML = `<i class="fa-solid fa-unlock me-1"></i>ปลดล็อกแล้ว พร้อมทำแบบทดสอบหลังเรียน`;
      btnPost.innerHTML = `<i class="fa-solid fa-pen-to-square me-1"></i> เริ่มทำแบบทดสอบหลังเรียน`;
    }
  } else {
    preText.className = "small fw-semibold text-secondary mb-3";
    preText.textContent = "สถานะ: ยังไม่ได้ทำแบบทดสอบ";
    btnPre.disabled = false;
    btnPre.innerHTML = `<i class="fa-solid fa-pen-to-square me-1"></i> เริ่มทำแบบทดสอบก่อนเรียน`;

    postText.className = "small fw-semibold text-danger mb-3";
    postText.textContent = "สถานะ: ล็อกอยู่ (กรุณาทำก่อนเรียนก่อน)";
    btnPost.disabled = true;
    btnPost.innerHTML = `<i class="fa-solid fa-lock me-1"></i> เริ่มทำแบบทดสอบหลังเรียน`;
  }
}

function renderQuiz(mode) {
  currentMode = mode;
  document.getElementById("infoSection").classList.add("d-none");
  document.getElementById("quizSection").classList.remove("d-none");

  const isPre = mode === "pre";
  document.getElementById("quizBadge").className = `badge rounded-pill px-3 py-2 ${isPre ? "bg-primary" : "bg-success"}`;
  document.getElementById("quizBadge").textContent = isPre ? "Pre-test" : "Post-test";
  document.getElementById("quizTitle").textContent = isPre
    ? "แบบทดสอบก่อนเรียน (20 ข้อ)"
    : "แบบทดสอบหลังเรียน (20 ข้อ | เกณฑ์ผ่าน 80%)";

  document.getElementById("displayStudentName").textContent = currentStudent.fullName;
  document.getElementById("displayStudentId").textContent = currentStudent.studentId;
  document.getElementById("displayCenter").textContent = currentStudent.learningCenter;

  const container = document.getElementById("questionsContainer");
  container.innerHTML = "";
  const letters = ["ก.", "ข.", "ค.", "ง."];

  allQuestions.forEach((q, idx) => {
    const card = document.createElement("div");
    card.className = "question-card";
    let choicesHtml = "";
    q.choices.forEach((c, cIdx) => {
      const inputId = `q_${idx}_c_${cIdx}`;
      choicesHtml += `
        <div>
          <input class="choice-input" type="radio" name="q_${idx}" id="${inputId}" value="${cIdx}" required />
          <label class="choice-label" for="${inputId}">
            <span class="fw-bold text-primary">${letters[cIdx]}</span>
            <span>${c}</span>
          </label>
        </div>`;
    });
    card.innerHTML = `<div class="fw-semibold mb-3">${idx + 1}. ${q.question}</div>${choicesHtml}`;
    container.appendChild(card);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadQuestions();

  document.getElementById("btnCheckStatus").addEventListener("click", async () => {
    const studentId = document.getElementById("studentId").value.trim();
    const fullName = document.getElementById("fullName").value.trim();
    const learningCenter = document.getElementById("learningCenter").value;

    if (!studentId || !fullName || !learningCenter) {
      Swal.fire("กรุณากรอกข้อมูลให้ครบ", "โปรดระบุรหัสนักศึกษา ชื่อ-นามสกุล และศูนย์การเรียน", "warning");
      return;
    }

    currentStudent = { studentId, fullName, learningCenter };
    Swal.showLoading();
    try {
      const status = await fetchStudentStatus(studentId);
      Swal.close();
      updateSelectionUI(status);
      document.getElementById("testSelection").classList.remove("d-none");
    } catch (e) {
      Swal.fire("เกิดข้อผิดพลาด", "ไม่สามารถตรวจสอบสถานะได้ในขณะนี้", "error");
    }
  });

  // ปิดไม่ให้กดเข้าทำแบบทดสอบก่อนเรียน
document.getElementById("btnStartPre").addEventListener("click", () => {
  Swal.fire({
    icon: "info",
    title: "ปิดรับคำตอบแล้ว",
    text: "หมดเวลาทำแบบทดสอบก่อนเรียนแล้วครับ",
    confirmButtonText: "รับทราบ"
  });
});

// ปิดไม่ให้กดเข้าทำแบบทดสอบหลังเรียน
document.getElementById("btnStartPost").addEventListener("click", () => {
  Swal.fire({
    icon: "warning",
    title: "หมดเวลาทำแบบทดสอบ",
    text: "หมดเวลาทำแบบทดสอบหลังเรียนแล้วครับ",
    confirmButtonText: "รับทราบ"
  });
});

  document.getElementById("btnBackHome").addEventListener("click", () => {
    document.getElementById("quizSection").classList.add("d-none");
    document.getElementById("infoSection").classList.remove("d-none");
  });

  document.getElementById("quizForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    let score = 0;
    allQuestions.forEach((q, idx) => {
      const selected = document.querySelector(`input[name="q_${idx}"]:checked`);
      if (selected && Number(selected.value) === q.answer) {
        score++;
      }
    });

    const percent = Math.round((score / allQuestions.length) * 100);
    const passed = currentMode === "post" && score >= PASS_SCORE;

    Swal.showLoading();
    await saveExamResult({
      studentId: currentStudent.studentId,
      fullName: currentStudent.fullName,
      learningCenter: currentStudent.learningCenter,
      mode: currentMode,
      score,
      total: allQuestions.length,
      percent,
      passed
    });

    if (currentMode === "pre") {
      Swal.fire({
        icon: "success",
        title: "ส่งแบบทดสอบก่อนเรียนเรียบร้อย!",
        html: `คุณทำได้ <strong>${score} / ${allQuestions.length} คะแนน (${percent}%)</strong><br/>ระบบได้ปลดล็อกแบบทดสอบหลังเรียนให้คุณแล้ว`,
        confirmButtonText: "ตกลง"
      }).then(async () => {
        const status = await fetchStudentStatus(currentStudent.studentId);
        updateSelectionUI(status);
        document.getElementById("quizSection").classList.add("d-none");
        document.getElementById("infoSection").classList.remove("d-none");
      });
    } else if (passed) {
      Swal.fire({
        icon: "success",
        title: "ขอแสดงความยินดี! คุณสอบผ่านเกณฑ์",
        html: `คะแนนหลังเรียนของคุณ: <strong>${score} / ${allQuestions.length} คะแนน (${percent}%)</strong><br/>ผ่านเกณฑ์ ${PASS_PERCENT}% และได้รับเกียรติบัตร <strong>โดยครูจะจัดส่งให้ภายหลัง</strong>`,
        confirmButtonText: "รับทราบ"
      }).then(async () => {
        const status = await fetchStudentStatus(currentStudent.studentId);
        updateSelectionUI(status);
        document.getElementById("quizSection").classList.add("d-none");
        document.getElementById("infoSection").classList.remove("d-none");
      });
    } else {
      Swal.fire({
        icon: "warning",
        title: "ยังไม่ผ่านเกณฑ์ 80%",
        html: `คะแนนหลังเรียนของคุณ: <strong>${score} / ${allQuestions.length} คะแนน (${percent}%)</strong><br/>ต้องได้ตั้งแต่ <strong>${PASS_SCORE}/${allQuestions.length} คะแนน (80%)</strong> ขึ้นไป สามารถกลับไปทบทวนและสอบใหม่อีกครั้งได้ครับ`,
        confirmButtonText: "ตกลง"
      }).then(async () => {
        const status = await fetchStudentStatus(currentStudent.studentId);
        updateSelectionUI(status);
        document.getElementById("quizSection").classList.add("d-none");
        document.getElementById("infoSection").classList.remove("d-none");
      });
    }
  });
});
