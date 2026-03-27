/**
 * Invoice Sending — emailProcessorFunction Lambda
 * Node 24 TypeScript
 *
 * Odoo invoice email sending — PRESERVED exactly as-is per STATE.md D-21.
 * odoo-await is in the Lambda layer at /opt/.
 *
 * This file handles Odoo transaction logging for invoice emails.
 * Pure TypeScript translation from source: require -> import, no logic changes.
 */

// odoo-await is in the Lambda layer at /opt/
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Odoo = require('odoo-await');

// These are layer-provided utilities
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Utils = require('/opt/utils');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { logger } = require('/opt/utils/logger');

const APP_NAME = 'Pickpacer';

// Refers to /opt/constants/common/index — available in Lambda layer
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { noFirstNameLabel } = require('/opt/constants/common/index');

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { params } = require('../constants');

interface InvoiceData {
  orderId?: string;
  id?: string;
  display_name?: string;
  name?: string;
  total?: string | number;
  paymentState?: string;
}

interface UserData {
  firstName?: string;
}

interface EventData {
  eventName?: string;
}

interface Registrant {
  firstName?: string;
  lastName?: string;
  lineItem?: {
    category?: {
      event?: {
        metricUsedIsKm?: boolean;
      };
      distance?: string | number;
      categoryType?: string;
      categoryValue?: string | number;
    };
  };
}

/**
 * Get parameter value from SSM Parameters array.
 */
const getParamsValue = (
  paramKey: string,
  Parameters: Array<{ Name?: string; Value?: string }>
): string => {
  const param = Parameters.find((p) => p.Name === paramKey);
  return param?.Value ?? '';
};

/**
 * Format distance value for display in email.
 */
const formatDistanceValue = (
  isKm: boolean,
  distance: string | number | undefined
): string => {
  if (distance === undefined || distance === null) return '';
  return `${distance} ${isKm ? 'km' : 'mi'}`;
};

/**
 * Send invoice email via Odoo.
 * Preserved exactly as-is per D-21 — no logic changes.
 */
export async function invoiceSending(
  ctx: Record<string, unknown>,
  {
    partnerIdToSendTo,
    userData,
    invoiceData,
    registrants,
    eventData,
  }: {
    partnerIdToSendTo: string;
    userData?: UserData;
    invoiceData?: InvoiceData;
    registrants?: Registrant[];
    eventData?: EventData;
  },
  Parameters: Array<{ Name?: string; Value?: string }>
): Promise<{ success: boolean; error?: string }> {
  logger.info(
    ctx,
    'Data partnerIdToSendTo, registrants, userData, invoiceData, eventData :',
    JSON.stringify(partnerIdToSendTo),
    JSON.stringify(registrants),
    JSON.stringify(userData),
    JSON.stringify(invoiceData),
    JSON.stringify(eventData)
  );

  try {
    const password = getParamsValue(params.ODOO_PASSWORD, Parameters);
    const username = getParamsValue(params.ODOO_USERNAME, Parameters);
    const database = getParamsValue(params.ODOO_DATABASE, Parameters);
    const baseUrl = getParamsValue(params.ODOO_URL, Parameters);

    const odoo = new Odoo({
      baseUrl,
      db: database,
      username,
      password,
    });

    await odoo.connect();

    logger.info(ctx, `Registrants orderId - [${invoiceData?.orderId}] : ${JSON.stringify(registrants)}`);

    const odooSendingParams = [
      {
        move_ids: [[6, false, [Number.parseInt(invoiceData?.id ?? '0', 10)]]],
        mode: 'invoice_single',
        mail_partner_ids: [[6, false, [Number.parseInt(partnerIdToSendTo, 10)]]],
        checkbox_download: false,
        checkbox_send_mail: true,
        checkbox_ubl_cii_xml: false,
        mail_subject: `Invoice for ${eventData?.eventName} - ${invoiceData?.name}`,
        mail_body: `<div style="margin:0px; padding:0px">
                    <p style="margin:0px; padding:0px; font-size:13px">
                        Dear ${userData?.firstName === noFirstNameLabel ? `Ma'am/Sir` : userData?.firstName},
                        <br><br>
                        Thank you for your participation in ${eventData?.eventName}.
                        Please find below the details of your invoice.

                        <br><br>
                        Invoice Details:
                        <ul>
                            <li><strong>Invoice Number:</strong> ${invoiceData?.display_name}</li>
                            <li><strong>Total Amount:</strong> &#8369;&nbsp;${invoiceData?.total}</li>
                            <li><strong>Payment Status:</strong> ${invoiceData?.paymentState}</li>
                        </ul>

                        ${
                          registrants && registrants.length > 0
                            ? `
                        Registrant Details:
                        <ul>
                            ${registrants
                              .map(
                                (registrant) => `
                            <li>
                                <strong>${registrant?.firstName} ${registrant?.lastName}</strong> -
                                ${formatDistanceValue(
                                  registrant?.lineItem?.category?.event?.metricUsedIsKm ?? true,
                                  registrant?.lineItem?.category?.distance
                                )} ${registrant?.lineItem?.category?.categoryType || 'Open'} ${
                                  registrant?.lineItem?.category?.categoryValue || ''
                                }
                            </li>
                            `
                              )
                              .join('')}
                        </ul>
                        `
                            : ''
                        }

                        <br>
                        The invoice is attached to this email for your records.

                        <br><br>
                        Do not hesitate to contact us if you have any questions or require further assistance.

                        <br><br>
                        Best regards,
                        ${APP_NAME} Team

                        <br><br>
                        <p data-o-mail-quote="1">--<br data-o-mail-quote="1">
                        <a href="mailto:support@pickpacer.com?subject=Inquiries for ${invoiceData?.display_name}">
                        support@pickpacer.com
                        </a></p>
                    </p>
                </div>`,
        mail_attachments_widget: [
          {
            id: 417,
            name: `${invoiceData?.display_name}.pdf`,
            mimetype: 'application/pdf',
            placeholder: false,
            protect_from_deletion: true,
          },
        ],
        mail_template_id: 9,
      },
    ];

    const testingMe = await odoo.execute_kw('account.move.send', 'create', [odooSendingParams]);
    logger.info(ctx, 'TestingMe:', JSON.stringify(testingMe));

    const readingMe = await odoo.execute_kw('account.move.send', 'read', [[testingMe]]);
    logger.info(ctx, 'ReadingMe:', JSON.stringify(readingMe));

    const triggerActionSendEmail = await odoo.execute_kw('account.move.send', 'action_send_and_print', [
      [testingMe],
    ]);

    logger.info(ctx, 'TriggerActionSendEmail:', JSON.stringify(triggerActionSendEmail));

    return { success: true };
  } catch (error) {
    logger.error(ctx, 'Error:', JSON.stringify(error));
    return {
      success: false,
      error: `Error States: ${JSON.stringify(error)}`,
    };
  }
}
