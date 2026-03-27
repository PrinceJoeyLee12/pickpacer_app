/**
 * Movider SMS Helper — processSendingSMS Lambda
 * Node 24 TypeScript — uses native fetch (no axios/node-fetch needed)
 *
 * API: POST https://www.movider.co/api/v1/sms
 * Auth: X-Movider-APIKey header
 * Body: URL-encoded form data (api_key, api_secret, to, from, text)
 */
const MOVIDER_BASE_URL = process.env.MOVIDER_BASE_URL ?? 'https://www.movider.co/api/v1';

/**
 * Send SMS via Movider API.
 * @param apiKey - Movider API key from Secrets Manager
 * @param phoneNumber - Recipient phone number (with country code, e.g. +639...)
 * @param message - SMS text content
 * @param senderName - Sender name (default: Pickpacer)
 * @returns provider message ID on success
 * @throws Error with code SMS_SEND_FAILED on failure
 */
export async function sendSMSViaMovider(
  apiKey: string,
  phoneNumber: string,
  message: string,
  senderName: string = 'Pickpacer'
): Promise<string> {
  const url = `${MOVIDER_BASE_URL}/sms`;

  const encodedParams = new URLSearchParams();
  encodedParams.set('api_key', apiKey);
  encodedParams.set('to', phoneNumber);
  encodedParams.set('from', senderName);
  encodedParams.set('text', message);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'X-Movider-APIKey': apiKey,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: encodedParams,
  });

  const data = (await response.json()) as MoviderResponse;

  if (!response.ok) {
    throw new Error(`SMS_SEND_FAILED: Movider API error ${response.status}: ${data?.message ?? response.statusText}`);
  }

  const messageId = data.phone_number_list?.[0]?.message_id;
  if (!messageId) {
    throw new Error(`SMS_SEND_FAILED: No message_id in Movider response`);
  }

  return messageId;
}

interface MoviderResponse {
  status?: string;
  message?: string;
  phone_number_list?: Array<{
    message_id?: string;
    total_sms?: number;
    price?: string;
  }>;
  remaining_balance?: string;
}
