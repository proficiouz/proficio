import { NextRequest } from "next/server";
import {
  createGoogleState,
  getGoogleWebConfig,
  googleAuthorizationUrl,
  googleLoginError,
  oauthRedirect,
  rememberGoogleState,
} from "@/lib/google-oauth";

export async function GET(req: NextRequest) {
  const flow = createGoogleState(req.nextUrl.searchParams.get("locale"), req.nextUrl.searchParams.get("next"));
  const config = await getGoogleWebConfig();
  if (!config) return googleLoginError(flow.locale, flow.next, "unavailable");

  const res = oauthRedirect(googleAuthorizationUrl(config, flow));
  rememberGoogleState(req, res, flow);
  return res;
}
