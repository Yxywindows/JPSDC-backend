import { insertMailContact } from '../repositories/publicationRepository.js';

const TEMPLATES = {
  submission_confirm: (ticket) => ({
    subject: `【数据发布申请】您的申请已提交 - ${ticket.ticketNo}`,
    body: `您好 ${ticket.submitterName}，\n\n您提交的数据发布申请已收到。\n\n工单编号：${ticket.ticketNo}\n数据名称：${ticket.resourceName}\n当前状态：主中心待分发\n\n请等待主中心管理员分配审核任务，进度可在个人中心查看。\n\n江苏省科学数据中心`,
  }),
  assigned_notify: (ticket, reviewerName) => ({
    subject: `【数据发布审核】工单已分配 - ${ticket.ticketNo}`,
    body: `您好 ${reviewerName}，\n\n一份数据发布审核工单已分配给您。\n\n工单编号：${ticket.ticketNo}\n数据名称：${ticket.resourceName}\n提交人：${ticket.submitterName}\n\n请登录分中心管理系统进行审核。\n\n江苏省科学数据中心`,
  }),
  review_started_notify: (ticket) => ({
    subject: `【数据发布审核】分中心已开始审核 - ${ticket.ticketNo}`,
    body: `您好 ${ticket.submitterName}，\n\n您的数据发布申请（${ticket.ticketNo}）已由分中心管理员开始审核，请耐心等待。\n\n江苏省科学数据中心`,
  }),
  revision_request: (ticket) => ({
    subject: `【数据发布审核】申请需要修改 - ${ticket.ticketNo}`,
    body: `您好 ${ticket.submitterName}，\n\n您的数据发布申请（${ticket.ticketNo}）需要修改后重新提交。\n\n审核意见：${ticket.reviewNote ?? '请参考系统内详情'}\n\n请登录个人中心查看详情并重新提交。\n\n江苏省科学数据中心`,
  }),
  approved_notify: (ticket) => ({
    subject: `【数据发布审核】审核已通过 - ${ticket.ticketNo}`,
    body: `您好 ${ticket.submitterName}，\n\n您的数据发布申请（${ticket.ticketNo}）已通过分中心审核，等待主中心确认发布。\n\n江苏省科学数据中心`,
  }),
  rejected_notify: (ticket) => ({
    subject: `【数据发布审核】申请已驳回 - ${ticket.ticketNo}`,
    body: `您好 ${ticket.submitterName}，\n\n您的数据发布申请（${ticket.ticketNo}）未通过审核。\n\n驳回理由：${ticket.reviewNote ?? '请参考系统内详情'}\n\n如有疑问请联系管理员。\n\n江苏省科学数据中心`,
  }),
  published_notify: (ticket) => ({
    subject: `【数据发布审核】数据已发布 - ${ticket.ticketNo}`,
    body: `您好 ${ticket.submitterName}，\n\n恭喜！您的数据（${ticket.resourceName}）已正式发布。\n\n工单编号：${ticket.ticketNo}\n发布时间：${new Date().toLocaleString('zh-CN')}\n\n感谢您对江苏省科学数据中心的贡献。\n\n江苏省科学数据中心`,
  }),
};

export async function sendMockMail(mailType, ticket, { recipientEmail, recipientName, senderId, senderRole, extra = {} } = {}) {
  const template = TEMPLATES[mailType];
  if (!template) return;

  const { subject, body } = template({ ...ticket, ...extra });
  console.log(`[mock-mail] ${mailType} → ${recipientEmail} | ${subject}`);

  await insertMailContact({
    ticketId:       ticket.id,
    mailType,
    senderId:       senderId ?? null,
    senderRole:     senderRole ?? 'system',
    recipientEmail,
    recipientName:  recipientName ?? null,
    subject,
    body,
  });
}
