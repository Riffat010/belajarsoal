export type Language = 'id' | 'en';

export interface TranslationDictionary {
    // Header & Meta
    appTitle: string;
    appSubtitle: string;
    loadingText: string;
    thinkingAiNotice: string;

    // Start Screen
    examModeLabel: string;
    modeIelts: string;
    modeFreestyle: string;
    engineLabel: string;
    enginePrimary: string;
    engineDeepseek: string;
    promptOrSyllabusLabel: string;
    promptPlaceholder: string;
    promptVerified: string;
    promptVerifying: string;
    orDivider: string;
    uploadSyllabusButton: string;
    syllabusTooltip: string;
    notesLabel: string;
    notesRequiredBadge: string;
    notesOptionalBadge: string;
    notesPlaceholder: string;
    notesTooltip: string;
    materialFilesLabel: string;
    materialFilesUploadButton: string;
    materialFilesMaxLimit: string;
    desmosCheckbox: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    nameInvalidError: string;
    educationLevelLabel: string;
    selectLevelPlaceholder: string;
    idCardLabel: string;
    idCardUploadButton: string;
    analyzingIdCard: string;
    idCardVerified: string;
    idCardFailed: string;
    startExamButton: string;
    exportPdfButton: string;
    quoteSourcesLabel: string;
    educationLevels: string[];

    // Errors & Dialogs
    fillEducationLevelFirst: string;
    uploadIdCardFirst: string;
    idCardNotVerifiedYet: string;
    validPromptOrFileRequired: string;
    notesRequiredAlert: string;
    errorModalTitle: string;
    savedProgress: string;
    resumeButton: string;
    retryButton: string;
    cancelButton: string;

    // Security Scanner (Data Matrix Verification)
    securityScanTitle: string;
    securityScanDesc: string;
    securityScanCameraPrompt: string;
    securityScanInstructions: string;
    securityScanCameraError: string;
    securityScanVerifying: string;
    securityScanSuccess: string;
    securityScanFailed: string;
    securityScanUploadFile: string;
    securityScanSwitchCamera: string;
    securityScanClose: string;
    securitySessionActive: string;
    securitySessionInactive: string;
    securitySessionLockNow: string;
    securitySessionScanNow: string;
    securitySessionRemaining: (min: number, sec: number) => string;

    // CBT Screen Top Bar
    pauseExam: string;
    resumeExam: string;
    exportLatex: string;
    exportLatexProcessing: string;
    questionCounter: (current: number, total: number) => string;
    desmosCalculatorTitle: string;
    questionListTitle: string;

    // CBT Question Area
    questionNumber: (num: number) => string;
    doubtFlag: string;
    zoomDiagram: string;
    latexTableLabel: string;
    readingReference: string;
    essayAnswerPlaceholder: string;
    canvasPen: string;
    canvasEraser: string;
    canvasHand: string;
    previousButton: string;
    nextButton: string;
    finishExamButton: string;

    // CBT Modals & Overlays
    finishConfirmTitle: string;
    finishConfirmMessage: string;
    confirmSubmitButton: string;
    cancelModalButton: string;
    latexModalTitle: string;
    latexSubjectLabel: string;
    latexSubjectPlaceholder: string;
    latexConfirmButton: string;
    examPausedTitle: string;
    examPausedDesc: string;
    examResumeAction: string;

    // SideNav
    navTitle: string;
    navAnswered: string;
    navFlagged: string;
    navUnanswered: string;
    exitExamButton: string;
    exitConfirmTitle: string;
    exitConfirmMessage: string;
    confirmExitButton: string;

    // Results Screen
    reportBadge: string;
    completedOn: (dateStr: string) => string;
    resultTitle: string;
    finalScoreLabel: string;
    calculatingScore: string;
    scoreRatingA: string;
    scoreRatingB: string;
    scoreRatingC: string;
    scoreRatingD: string;
    retakeExamButton: string;
    statCorrect: string;
    statIncorrect: string;
    statTotalTime: string;
    statAccuracy: string;
    filterAll: string;
    filterCorrect: string;
    filterIncorrect: string;
    searchPlaceholder: string;
    expandAll: string;
    collapseAll: string;
    questionTypeMC: string;
    questionTypeEssay: string;
    userAnswerLabel: string;
    correctAnswerLabel: string;
    noAnswerProvided: string;
    explanationLabel: string;
    aiFeedbackLabel: string;
    consultantTitle: string;
    consultantSubtitle: string;
    consultantPlaceholder: string;
    consultantSend: string;
    quickPrompt1: string;
    quickPrompt2: string;
    quickPrompt3: string;
}

export const translations: Record<Language, TranslationDictionary> = {
    id: {
        appTitle: "BelajarSoal",
        appSubtitle: "Siapkan dirimu untuk ujian.",
        loadingText: "Memuat...",
        thinkingAiNotice: "Proses ini menggunakan Thinking AI (32k Tokens) yang membutuhkan waktu 30-90 detik. Mohon jangan tutup aplikasi.",

        examModeLabel: "Pilih Mode Ujian",
        modeIelts: "IELTS",
        modeFreestyle: "BEBAS",
        engineLabel: "Pilih Engine AI",
        enginePrimary: "Model Utama",
        engineDeepseek: "Model Cadangan",
        promptOrSyllabusLabel: "Masukkan Perintah atau Unggah Silabus",
        promptPlaceholder: "Contoh: Buat 5 soal pilihan ganda tentang pencernaan.",
        promptVerified: "Perintah valid dan siap diproses.",
        promptVerifying: "Memverifikasi perintah...",
        orDivider: "ATAU",
        uploadSyllabusButton: "Unggah Silabus/Kisi-kisi (.pdf / .md)",
        syllabusTooltip: "Sistem otomatis memindai seluruh kolom kisi-kisi PDF untuk menyinkronkan jumlah soal ujian asli (misal: otomatis membuat 35 atau 40 butir soal secara berurutan).",
        notesLabel: "Keterangan",
        notesRequiredBadge: "(Wajib diisi)",
        notesOptionalBadge: "(Opsional)",
        notesPlaceholder: "Contoh: Fokus bab 3, atau ketik 'Buat 10 soal' untuk membatasi jumlah secara kustom.",
        notesTooltip: "Anda dapat memaksa jumlah pembuatan soal tertentu dengan menuliskan angka pada keterangan di atas (misal: \"Buat 15 soal\").",
        materialFilesLabel: "File Dukungan Materi / Rujukan Buku (Opsional, Maks 9)",
        materialFilesUploadButton: "Pilih / Unggah File Rujukan (.pdf / .md)",
        materialFilesMaxLimit: "Batas maksimal 9 file rujukan telah tercapai.",
        desmosCheckbox: "Sediakan Kalkulator Grafik Desmos",
        fullNameLabel: "Nama Lengkap",
        fullNamePlaceholder: "Sesuai kartu identitas",
        nameInvalidError: "Nama tidak valid. Harap gunakan nama lengkap asli.",
        educationLevelLabel: "Jenjang Pendidikan",
        selectLevelPlaceholder: "Pilih Jenjang",
        idCardLabel: "Kartu Identitas",
        idCardUploadButton: "Unggah Kartu",
        analyzingIdCard: "Menganalisis kartu identitas...",
        idCardVerified: "Verifikasi Berhasil. Siap untuk memulai.",
        idCardFailed: "Verifikasi Gagal",
        startExamButton: "Mulai Ujian",
        exportPdfButton: "Ekspor PDF",
        quoteSourcesLabel: "Sumber dari Google Search:",
        educationLevels: [
            'SMP/Sederajat',
            'SMA/Sederajat',
            'Diploma (D1/D2/D3)',
            'Sarjana (S1)',
            'Magister (S2)',
            'Lainnya'
        ],

        fillEducationLevelFirst: "Mohon isi Jenjang Pendidikan terlebih dahulu.",
        uploadIdCardFirst: "Mohon unggah kartu pelajar Anda.",
        idCardNotVerifiedYet: "Verifikasi kartu pelajar belum berhasil.",
        validPromptOrFileRequired: "Mohon unggah file atau masukkan perintah yang valid.",
        notesRequiredAlert: "Kolom 'Keterangan' wajib diisi jika Anda memasukkan perintah.",
        errorModalTitle: "Terjadi Kesalahan",
        savedProgress: "Progress Tersimpan:",
        resumeButton: "TERUSKAN",
        retryButton: "Coba Lagi",
        cancelButton: "Batal",

        // Security Scanner (Data Matrix Verification)
        securityScanTitle: "Verifikasi Keamanan Barcode",
        securityScanDesc: "Arahkan barcode Data Matrix rahasia Anda ke kamera untuk membuka akses pembuatan soal.",
        securityScanCameraPrompt: "Akses kamera diperlukan untuk memindai barcode keamanan.",
        securityScanInstructions: "Posisikan barcode Data Matrix tepat di dalam kotak pemindai.",
        securityScanCameraError: "Gagal mengakses kamera. Pastikan izin kamera telah diberikan atau unggah gambar barcode secara langsung.",
        securityScanVerifying: "Memverifikasi kode rahasia...",
        securityScanSuccess: "Verifikasi Berhasil! Akses dibuka.",
        securityScanFailed: "Barcode tidak valid atau kode rahasia salah. Akses ditolak.",
        securityScanUploadFile: "Atau Unggah Gambar Barcode",
        securityScanSwitchCamera: "Ganti Kamera",
        securityScanClose: "Tutup",
        securitySessionActive: "Sesi Keamanan Aktif",
        securitySessionInactive: "Keamanan Barcode: Sesi 3 menit diperlukan sebelum mulai ujian / ekspor PDF.",
        securitySessionLockNow: "Kunci Sesi",
        securitySessionScanNow: "Pindai Barcode Sekarang",
        securitySessionRemaining: (min, sec) => `Sisa Sesi: ${min}m ${String(sec).padStart(2, '0')}s (Berlaku 3 Menit)`,

        pauseExam: "Jeda Ujian",
        resumeExam: "Lanjutkan Ujian",
        exportLatex: "Ekspor LaTeX",
        exportLatexProcessing: "Memproses...",
        questionCounter: (current, total) => `Soal ${current} / ${total}`,
        desmosCalculatorTitle: "Kalkulator Grafik Desmos",
        questionListTitle: "Navigasi Nomor Soal",

        questionNumber: (num) => `Soal No. ${num}`,
        doubtFlag: "Ragu-ragu",
        zoomDiagram: "Perbesar",
        latexTableLabel: "Tabel Data",
        readingReference: "Rujukan Wacana",
        essayAnswerPlaceholder: "Tulis jawaban Anda di sini...",
        canvasPen: "Pulpen",
        canvasEraser: "Penghapus",
        canvasHand: "Geser (Hand)",
        previousButton: "Sebelumnya",
        nextButton: "Selanjutnya",
        finishExamButton: "Selesaikan Ujian",

        finishConfirmTitle: "Konfirmasi Selesai Ujian",
        finishConfirmMessage: "Apakah Anda yakin ingin mengumpulkan jawaban ujian ini?",
        confirmSubmitButton: "Ya, Selesaikan",
        cancelModalButton: "Batal",
        latexModalTitle: "Ekspor ke PDFLaTeX",
        latexSubjectLabel: "Berikan Nama Subjek:",
        latexSubjectPlaceholder: "Contoh: Matematika, Fisika, dll.",
        latexConfirmButton: "Konfirmasi",
        examPausedTitle: "Ujian Dijeda",
        examPausedDesc: "Waktu ujian sedang dihentikan sementara. Klik tombol di bawah untuk melanjutkan.",
        examResumeAction: "Lanjutkan Ujian",

        navTitle: "Navigasi Soal",
        navAnswered: "Sudah",
        navFlagged: "Ragu",
        navUnanswered: "Belum",
        exitExamButton: "Keluar ke Beranda",
        exitConfirmTitle: "Konfirmasi Keluar CBT",
        exitConfirmMessage: "Apakah Anda yakin ingin keluar dari sesi CBT dan kembali ke dashboard beranda? Jawaban yang telah Anda isi akan tetap tersimpan di Arsip BelajarSoal.",
        confirmExitButton: "Ya, Keluar",

        reportBadge: "Laporan CBT",
        completedOn: (dateStr) => `• Selesai pada ${dateStr}`,
        resultTitle: "Evaluasi Kelulusan Ujian",
        finalScoreLabel: "Skor Akhir",
        calculatingScore: "Mengkalkulasi...",
        scoreRatingA: "Sangat Baik (A)",
        scoreRatingB: "Baik (B)",
        scoreRatingC: "Cukup Baik (C)",
        scoreRatingD: "Perlu Latihan Ekstra",
        retakeExamButton: "Ulangi Ujian",
        statCorrect: "Jawaban Benar",
        statIncorrect: "Jawaban Salah",
        statTotalTime: "Total Waktu",
        statAccuracy: "Tingkat Akurasi",
        filterAll: "Semua Soal",
        filterCorrect: "Hanya Benar",
        filterIncorrect: "Hanya Salah",
        searchPlaceholder: "Cari soal atau indikator materi...",
        expandAll: "Buka Semua Pembahasan",
        collapseAll: "Tutup Semua Pembahasan",
        questionTypeMC: "Pilihan Ganda",
        questionTypeEssay: "Esai / Uraian",
        userAnswerLabel: "Jawaban Siswa",
        correctAnswerLabel: "Kunci Jawaban Benar",
        noAnswerProvided: "Tidak dijawab",
        explanationLabel: "Pembahasan & Analisis",
        aiFeedbackLabel: "Feedback AI",
        consultantTitle: "AI Konsultan Hasil Ujian",
        consultantSubtitle: "Tanyakan analisis kelemahan, konsep sulit, atau strategi belajar kamu.",
        consultantPlaceholder: "Tanyakan sesuatu tentang hasil ujian atau materi soal...",
        consultantSend: "Kirim",
        quickPrompt1: "Jelaskan konsep soal yang paling banyak saya salahkan",
        quickPrompt2: "Bagaimana strategi belajar efektif untuk materi ini?",
        quickPrompt3: "Berikan rangkuman materi ringkas untuk perbaikan nilai"
    },
    en: {
        appTitle: "BelajarSoal",
        appSubtitle: "Prepare yourself for your exams.",
        loadingText: "Loading...",
        thinkingAiNotice: "This process uses Thinking AI (32k Tokens) which may take 30-90 seconds. Please do not close the app.",

        examModeLabel: "Select Exam Mode",
        modeIelts: "IELTS",
        modeFreestyle: "CUSTOM",
        engineLabel: "Select AI Engine",
        enginePrimary: "Primary Model",
        engineDeepseek: "Backup Model",
        promptOrSyllabusLabel: "Enter Instructions or Upload Syllabus",
        promptPlaceholder: "Example: Create 5 multiple-choice questions on human digestive system.",
        promptVerified: "Prompt verified and ready to generate.",
        promptVerifying: "Verifying prompt...",
        orDivider: "OR",
        uploadSyllabusButton: "Upload Syllabus / Blueprint (.pdf / .md)",
        syllabusTooltip: "The system automatically analyzes all PDF blueprint columns to match the actual exam question count (e.g. automatically generates 35 or 40 items in sequence).",
        notesLabel: "Additional Notes",
        notesRequiredBadge: "(Required)",
        notesOptionalBadge: "(Optional)",
        notesPlaceholder: "Example: Focus on Chapter 3, or type 'Create 10 questions' to set a custom question limit.",
        notesTooltip: "You can specify an exact number of questions by writing a number in the notes above (e.g. \"Create 15 questions\").",
        materialFilesLabel: "Supporting Reference Materials / Books (Optional, Max 9)",
        materialFilesUploadButton: "Choose / Upload Reference File (.pdf / .md)",
        materialFilesMaxLimit: "Maximum limit of 9 reference files reached.",
        desmosCheckbox: "Enable Desmos Graphing Calculator",
        fullNameLabel: "Full Name",
        fullNamePlaceholder: "As shown on student ID card",
        nameInvalidError: "Invalid name. Please provide your real full name.",
        educationLevelLabel: "Education Level",
        selectLevelPlaceholder: "Select Level",
        idCardLabel: "Student / ID Card",
        idCardUploadButton: "Upload Card",
        analyzingIdCard: "Analyzing identity card...",
        idCardVerified: "Verification Successful. Ready to start.",
        idCardFailed: "Verification Failed",
        startExamButton: "Start Exam",
        exportPdfButton: "Export PDF",
        quoteSourcesLabel: "Source from Google Search:",
        educationLevels: [
            'Junior High School / Equivalent',
            'Senior High School / Equivalent',
            'Diploma (Associate Degree)',
            'Bachelor\'s Degree (Undergraduate)',
            'Master\'s Degree (Graduate)',
            'Other'
        ],

        fillEducationLevelFirst: "Please select an Education Level first.",
        uploadIdCardFirst: "Please upload your student/identity card.",
        idCardNotVerifiedYet: "Student ID card has not been verified.",
        validPromptOrFileRequired: "Please upload a syllabus file or provide a valid prompt.",
        notesRequiredAlert: "The 'Additional Notes' field is required when providing a prompt.",
        errorModalTitle: "An Error Occurred",
        savedProgress: "Saved Progress:",
        resumeButton: "RESUME",
        retryButton: "Try Again",
        cancelButton: "Cancel",

        // Security Scanner (Data Matrix Verification)
        securityScanTitle: "Barcode Security Verification",
        securityScanDesc: "Point your secret Data Matrix barcode to the camera to unlock question generation.",
        securityScanCameraPrompt: "Camera access is required to scan the security barcode.",
        securityScanInstructions: "Align the Data Matrix barcode within the scanning square.",
        securityScanCameraError: "Unable to access camera. Please allow camera permissions or upload the barcode image directly.",
        securityScanVerifying: "Verifying secret code...",
        securityScanSuccess: "Verification Successful! Access granted.",
        securityScanFailed: "Invalid barcode or secret code mismatch. Access denied.",
        securityScanUploadFile: "Or Upload Barcode Image",
        securityScanSwitchCamera: "Switch Camera",
        securityScanClose: "Close",
        securitySessionActive: "Security Session Active",
        securitySessionInactive: "Barcode Security: 3-minute active session required before starting exam / exporting PDF.",
        securitySessionLockNow: "Lock Session",
        securitySessionScanNow: "Scan Barcode Now",
        securitySessionRemaining: (min, sec) => `Remaining Session: ${min}m ${String(sec).padStart(2, '0')}s (Valid 3 Minutes)`,

        pauseExam: "Pause Exam",
        resumeExam: "Resume Exam",
        exportLatex: "Export LaTeX",
        exportLatexProcessing: "Processing...",
        questionCounter: (current, total) => `Question ${current} / ${total}`,
        desmosCalculatorTitle: "Desmos Graphing Calculator",
        questionListTitle: "Question Number Navigation",

        questionNumber: (num) => `Question No. ${num}`,
        doubtFlag: "Flag Question",
        zoomDiagram: "Enlarge",
        latexTableLabel: "Data Table",
        readingReference: "Reading Reference",
        essayAnswerPlaceholder: "Type your answer here...",
        canvasPen: "Pen",
        canvasEraser: "Eraser",
        canvasHand: "Pan (Hand)",
        previousButton: "Previous",
        nextButton: "Next",
        finishExamButton: "Finish Exam",

        finishConfirmTitle: "Confirm Finish Exam",
        finishConfirmMessage: "Are you sure you want to submit your exam answers?",
        confirmSubmitButton: "Yes, Submit",
        cancelModalButton: "Cancel",
        latexModalTitle: "Export to PDFLaTeX",
        latexSubjectLabel: "Enter Subject Name:",
        latexSubjectPlaceholder: "Example: Mathematics, Physics, etc.",
        latexConfirmButton: "Confirm",
        examPausedTitle: "Exam Paused",
        examPausedDesc: "Exam timer is temporarily stopped. Click the button below to resume.",
        examResumeAction: "Resume Exam",

        navTitle: "Question Navigation",
        navAnswered: "Answered",
        navFlagged: "Flagged",
        navUnanswered: "Unanswered",
        exitExamButton: "Exit to Dashboard",
        exitConfirmTitle: "Confirm Exit CBT",
        exitConfirmMessage: "Are you sure you want to exit this CBT session and return to the dashboard? Your answered questions will be saved in Arsip BelajarSoal.",
        confirmExitButton: "Yes, Exit",

        reportBadge: "CBT Report",
        completedOn: (dateStr) => `• Completed on ${dateStr}`,
        resultTitle: "Exam Assessment & Results",
        finalScoreLabel: "Final Score",
        calculatingScore: "Calculating...",
        scoreRatingA: "Excellent (A)",
        scoreRatingB: "Good (B)",
        scoreRatingC: "Satisfactory (C)",
        scoreRatingD: "Needs Practice",
        retakeExamButton: "Retake Exam",
        statCorrect: "Correct Answers",
        statIncorrect: "Incorrect Answers",
        statTotalTime: "Total Time",
        statAccuracy: "Accuracy Rate",
        filterAll: "All Questions",
        filterCorrect: "Correct Only",
        filterIncorrect: "Incorrect Only",
        searchPlaceholder: "Search questions or topic indicators...",
        expandAll: "Expand All Explanations",
        collapseAll: "Collapse All Explanations",
        questionTypeMC: "Multiple Choice",
        questionTypeEssay: "Essay / Free Response",
        userAnswerLabel: "Student Answer",
        correctAnswerLabel: "Correct Answer Key",
        noAnswerProvided: "No answer provided",
        explanationLabel: "Explanation & Analysis",
        aiFeedbackLabel: "AI Feedback",
        consultantTitle: "AI Exam Result Consultant",
        consultantSubtitle: "Ask about weak spots, challenging concepts, or targeted study plans.",
        consultantPlaceholder: "Ask something about your test results or question concepts...",
        consultantSend: "Send",
        quickPrompt1: "Explain the concepts behind the questions I answered incorrectly",
        quickPrompt2: "What is the best study strategy for this topic?",
        quickPrompt3: "Give me a concise summary to review and improve my score"
    }
};
