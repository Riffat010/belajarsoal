// SHA-256 calculation and verification for Data Matrix security barcode
// With 3-Minute Cryptographic Session Token

// The SHA-256 hash of secret string:
// "sdalimamislamicschoollimuspratamasmpitalfityanboardingschoolbogorsmaalwildanislamicschool14bumimutiara"
export const EXPECTED_SECRET_HASH = "34b1efb7a5fd6c65009e10b3abaaceff8e725b3d21e3cce81382a7b750ca2160";

const SESSION_TOKEN_KEY = "cbt_security_session_token";
const SESSION_EXPIRES_AT_KEY = "cbt_security_session_expires";

/**
 * Computes the SHA-256 hash of a string using Web Crypto API.
 * Returns lowercase hex string.
 */
export async function sha256Hex(plainText: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(plainText.trim());
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Checks whether scanned raw text matches the expected secret SHA-256 hash locally.
 */
export async function verifyBarcodeText(scannedText: string): Promise<boolean> {
    if (!scannedText) return false;
    const computedHash = await sha256Hex(scannedText);
    return computedHash.toLowerCase() === EXPECTED_SECRET_HASH.toLowerCase();
}

/**
 * Saves session token with expiration (3 minutes from issue).
 */
export function saveSessionToken(token: string, expiresAt: number): void {
    try {
        sessionStorage.setItem(SESSION_TOKEN_KEY, token);
        sessionStorage.setItem(SESSION_EXPIRES_AT_KEY, expiresAt.toString());
        // Dispatch custom event so UI components can update session state immediately
        window.dispatchEvent(new CustomEvent('cbt-security-session-changed'));
    } catch (e) {
        console.error("Failed to save session token in sessionStorage:", e);
    }
}

/**
 * Clears session token.
 */
export function clearSessionToken(): void {
    try {
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
        sessionStorage.removeItem(SESSION_EXPIRES_AT_KEY);
        window.dispatchEvent(new CustomEvent('cbt-security-session-changed'));
    } catch (e) {
        console.error("Failed to clear session token:", e);
    }
}

/**
 * Retrieves active session token if valid and not expired.
 */
export function getActiveSessionToken(): string | null {
    try {
        const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
        const expiresAt = parseInt(sessionStorage.getItem(SESSION_EXPIRES_AT_KEY) || '0', 10);
        if (token && expiresAt > Date.now()) {
            return token;
        }
        if (token) {
            clearSessionToken();
        }
        return null;
    } catch {
        return null;
    }
}

/**
 * Returns remaining seconds for active session (0 if expired/absent).
 */
export function getRemainingSessionSeconds(): number {
    try {
        const expiresAt = parseInt(sessionStorage.getItem(SESSION_EXPIRES_AT_KEY) || '0', 10);
        const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
        return remaining;
    } catch {
        return 0;
    }
}

/**
 * Checks if a 3-minute session is currently active and unexpired.
 */
export function isSessionActive(): boolean {
    return getRemainingSessionSeconds() > 0 && getActiveSessionToken() !== null;
}

/**
 * Verifies barcode with backend server and receives cryptographically signed 3-minute session token.
 */
export async function verifyBarcodeWithServer(scannedText: string): Promise<{
    success: boolean;
    token?: string;
    expiresAt?: number;
    expiresInSeconds?: number;
    error?: string;
}> {
    if (!scannedText) {
        return { success: false, error: "Teks barcode kosong." };
    }

    try {
        // Compute client SHA-256 for integrity check
        const clientHash = await sha256Hex(scannedText);

        const response = await fetch('/api/security/verify-barcode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                barcodeText: scannedText.trim(),
                clientHash
            })
        });

        const data = await response.json();

        if (response.ok && data.success && data.token) {
            saveSessionToken(data.token, data.expiresAt);
            return {
                success: true,
                token: data.token,
                expiresAt: data.expiresAt,
                expiresInSeconds: data.expiresInSeconds || 180
            };
        } else {
            return {
                success: false,
                error: data.error || 'Barcode tidak valid atau sandi rahasia salah.'
            };
        }
    } catch (err: any) {
        console.warn("Server verification network error, trying local fallback:", err);
        // Fallback: verify locally if server is offline or network fails
        const isLocallyValid = await verifyBarcodeText(scannedText);
        if (isLocallyValid) {
            const expiresAt = Date.now() + 3 * 60 * 1000;
            const fallbackToken = `offline_${Date.now()}_3min`;
            saveSessionToken(fallbackToken, expiresAt);
            return {
                success: true,
                token: fallbackToken,
                expiresAt,
                expiresInSeconds: 180
            };
        }
        return {
            success: false,
            error: err?.message || 'Gagal memverifikasi barcode dengan server.'
        };
    }
}
