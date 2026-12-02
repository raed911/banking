/** Test / reserved addresses never receive real email (bounces would hurt the sending domain's reputation). */
export function isTestAddress(email: string) {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  return /(^|\.)(example\.(com|org|net)|test|invalid|localhost|test\.vayro(\.app)?)$/.test(domain);
}
