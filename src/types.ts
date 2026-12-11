export interface Question {
    id: number;
    category?: string;
    type: 'essay' | 'multiple-choice';
    diagram: string | null;
    tikzCode?: string | null;
    graphicMode?: 'svg' | 'tikz' | null;
    imagePrompt?: string;
    question: string;
    choices?: string[];
    correctAnswer?: string;
    explanation?: string;
    cognitiveLevel?: string;
    indicator?: string;
    requiresDrawing?: boolean;
    latexTable?: string | null;
    referenceIdFrom?: number | null;
    referenceIdTo?: number | null;
    referenceType?: 'text' | 'table' | 'diagram' | 'image' | null;
    referenceContent?: string | null;
    referenceTitle?: string | null;
}

export interface UserData {
    name?: string;
    level: string;
    photo?: string;
}

export interface BookDocument {
    id: string;
    name: string;
    type: 'pdf' | 'md';
    size: number;
    mimeType: string;
    data?: ArrayBuffer;
    textContent?: string;
    uploadedAt: number;
}

export interface QuestionResult {
    score: number;
    isCorrect: boolean;
    feedback: string;
    mistakeAnalysis: string;
    status: 'loading' | 'done' | 'error';
}

export interface CbtDraftState {
    answers: (string | null)[];
    timers: number[];
    remainingSeconds?: number;
    currentQuestionIndex?: number;
    doubtAnswers?: Record<number, boolean>;
    eliminatedChoices?: Record<number, Record<number, boolean>>;
    questionHighlights?: Record<string, {
        textSpans: { start: number; end: number; color: 'yellow' | 'green' | 'blue' }[];
        mjxColors: Record<number, 'yellow' | 'green' | 'blue'>;
    }>;
    updatedAt: number;
}

export interface ExamArchiveItem {
    id: string;
    memCode?: string;
    subject: string;
    finalScore: number | null;
    questions: Question[];
    answers: (string | null)[];
    timers: number[];
    gradingResults: Record<number, QuestionResult>;
    userData: UserData;
    durationMinutes: number;
    useDesmos?: boolean;
    colorIndex: number;
    completedAt: number;
    draftState?: CbtDraftState;
}

export interface StartData {
    userData: UserData;
    mode: 'freestyle';
    customTime?: number;
    useDesmos?: boolean;
    initialShowDesmos?: boolean;
    language?: 'id' | 'en';
    detectedSubjectName?: string;
    importedQuestions?: Question[];
    archiveId?: string;
    memCode?: string;
    initialDraft?: CbtDraftState | null;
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

export type View = 'start' | 'cbt' | 'results';

export enum NavStatus {
    Current,
    Answered,
    Doubt,
    Timeout,
    Default,
}
