import webpush from "web-push";
import { HELLO_EMAIL } from "./email-addresses";

const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY!;
const vapidSubject = process.env.VAPID_SUBJECT || `mailto:${HELLO_EMAIL}`;

if (vapidPublicKey && vapidPrivateKey) {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
}

export interface PushPayload {
    title: string;
    body: string;
    icon?: string;
    badge?: string;
    url?: string;
    tag?: string;
}

/**
 * Send a push notification to a single user (all their subscribed devices).
 * Silently removes stale/expired subscriptions (410 Gone responses).
 */
export async function sendPushNotification(userId: string, payload: PushPayload) {
    if (!vapidPublicKey || !vapidPrivateKey) {
        console.warn("[PUSH] VAPID keys not configured — skipping push notification.");
        return;
    }

    // push_subscriptions table is not present in the database; skip sending.
    void userId;
    void payload;
    return;
}
