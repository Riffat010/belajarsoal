
export interface Quote {
    text: string;
    author: string;
    sources?: { uri: string; title: string; }[];
}

export interface Question {
    id: number;
    category?: string; 
    type: 'essay' | 'multiple-choice';
    diagram: string | null; // Base64 Image string or compiled SVG
    tikzCode?: string | null; // Kode TikZ murni (misal \begin{tikzpicture}...\end{tikzpicture}) untuk Matematika/Fisika
    graphicMode?: 'svg' | 'tikz' | null; // Mode grafis yang dipakai
    imagePrompt?: string; // Prompt internal untuk generate gambar
    question: string;
    choices?: string[];
    correctAnswer?: string;
    explanation?: string;
    cognitiveLevel?: string;
    indicator?: string;
    requiresDrawing?: boolean; // Flag baru untuk kontrol Canvas
    latexTable?: string | null; // LaTeX table (e.g., $$ \begin{array}... $$)
    referenceIdFrom?: number | null; // Rentang soal rujukan mulai dari
    referenceIdTo?: number | null; // Rentang soal rujukan sampai dengan
    referenceType?: 'text' | 'table' | 'diagram' | 'image' | null; // Jenis objek rujukan
    referenceContent?: string | null; // Konten rujukan (teks cerita, latex-table, SVG dll)
    referenceTitle?: string | null; // Judul rujukan (misal "Wacana A")
}

export interface UserData {
    name?: string;
    level: string;
    photo?: string;
}

export interface StartData {
    userData: UserData;
    mode: 'ielts' | 'freestyle';
    syllabusFile?: File;
    materialFile?: File; // File dukungan materi rujukan .pdf
    materialFiles?: File[]; // File-file dukungan materi rujukan .pdf (maks 9)
    prompt?: string;
    customTime?: number; // in minutes
    keterangan?: string;
    existingQuestions?: Question[]; 
    exportFormat?: 'pdf';
    engine?: 'nvidia' | 'gemini';
    useDesmos?: boolean;
    language?: 'id' | 'en';
    detectedSubjectName?: string;
}

export interface Criteria {
    taskResponse: number;
    coherenceCohesion: number;
    lexicalResource: number;
    grammaticalAccuracy: number;
}

export interface AIScore {
    overallBand: number;
    criteria?: Criteria;
    feedback?: string;
    correctedEssay?: string;
    isCorrect?: boolean;
}

export type View = 'start' | 'loadingQuestions' | 'cbt' | 'scoring' | 'results';

export enum NavStatus {
    Current,
    Answered,
    Doubt,
    Timeout,
    Default,
}
