import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { rateLimit, getIP, rateLimitResponse } from "@/lib/rate-limit";
import { isOnboardingComplete } from "@/lib/onboarding";

export async function proxy(request: NextRequest) {
    const { pathname, searchParams, origin } = request.nextUrl;

    // 0. Auth code rescue
    const isAuthPath = pathname.startsWith("/auth/");
    const hasCode = searchParams.has("code");

    if (hasCode && !isAuthPath) {
        const callbackUrl = new URL("/auth/callback", origin);
        searchParams.forEach((value, key) => {
            callbackUrl.searchParams.set(key, value);
        });
        if (!callbackUrl.searchParams.has("next")) {
            const type = searchParams.get("type");
            callbackUrl.searchParams.set(
                "next",
                type === "recovery" ? "/auth/reset-password" : "/dashboard"
            );
        }
        return NextResponse.redirect(callbackUrl);
    }

    const start = Date.now();
    const path = request.nextUrl.pathname;

    // 1. Apply Rate Limiting to sensitive paths
    if ((path.startsWith("/api") || path === "/login" || path === "/register") && process.env.NODE_ENV !== "development") {
        const ip = await getIP(request);
        const limit = path.startsWith("/api") ? 60 : 20;
        const bucket = path.startsWith("/api") ? "api" : path;
        const { success } = await rateLimit(`middleware:${bucket}:${ip}`, { limit, window: 60 * 1000 });

        if (!success) {
            return rateLimitResponse(request);
        }
    }

    let response = NextResponse.next({
        request: {
            headers: request.headers,
        },
    });

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    );
                    response = NextResponse.next({
                        request: {
                            headers: request.headers,
                        },
                    });
                    cookiesToSet.forEach(({ name, value, options }) =>
                        response.cookies.set(name, value, options)
                    );
                },
            },
        }
    );

    // API routes handle their own auth via validateAuth() — never run the onboarding gate for them.
    // Only dashboard pages and onboarding need the full session + DB check.
    const isProtectedRoute = path.startsWith("/dashboard") || path === "/onboarding";
    const isAuthGate = path === "/login" || path === "/register";
    const shouldCallGetUser =
        isAuthGate || path.startsWith("/dashboard") || path === "/onboarding";

    let user = null;
    if (shouldCallGetUser) {
        const { data: { user: authUser } } = await supabase.auth.getUser();
        user = authUser;
    }

    // 2. Session Idle Timeout Enforcement (30 Minutes)
    if (user) {
        const lastActiveValue = request.cookies.get("last-active")?.value;
        const lastActive = lastActiveValue ? parseInt(lastActiveValue) : null;
        const now = Date.now();
        const timeoutMs = 30 * 60 * 1000;

        if (lastActive && !isNaN(lastActive) && now - lastActive > timeoutMs) {
            console.log(`[middleware.ts] Session timeout for ${user.id} at ${path}`);
            await supabase.auth.signOut();
            const redirectResponse = withCookies(NextResponse.redirect(new URL("/login?timeout=true", request.url)), response);
            redirectResponse.cookies.delete("last-active");
            redirectResponse.cookies.delete("wb_onboarding_done");
            return redirectResponse;
        }

        response.cookies.set("last-active", now.toString(), {
            path: "/",
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 3600
        });
    }

    // 3. Protected Route Redirects
    if (path.startsWith("/dashboard") && !user) {
        return withCookies(NextResponse.redirect(new URL("/login", request.url)), response);
    }

    // 4. Onboarding Gate with Caching
    if (user && isProtectedRoute) {
        const isAlreadyComplete = request.cookies.get("wb_onboarding_done")?.value === "true";

        if (!isAlreadyComplete) {
            const { data: account, error: accountError } = await supabase
                .from("users")
                .select(`
                    role,
                    onboarding_completed_at,
                    seeker:job_seekers(full_name, location, bio, education_level, skills),
                    employer:employers!employers_user_id_fkey(company_name, industry, location)
                `)
                .eq("id", user.id)
                .single();

            if (!accountError) {
                const rawEmp = (account as any)?.employer;
                let resolvedEmp = Array.isArray(rawEmp) ? rawEmp[0] : rawEmp;
                if (!resolvedEmp && account?.role === "EMPLOYER") {
                    const { data: empByUserId, error: empErr } = await supabase
                        .from("employers")
                        .select("company_name, industry, location")
                        .or(`user_id.eq.${user.id},id.eq.${user.id}`)
                        .maybeSingle();
                    if (empByUserId) {
                        resolvedEmp = empByUserId;
                    }
                    if (empErr) {
                        console.error("[middleware] empByUserId error:", empErr);
                    }
                }

                const complete = isOnboardingComplete({
                    role: account?.role || "JOB_SEEKER",
                    seeker: (account as any)?.seeker || null,
                    employer: resolvedEmp || null,
                    completedAt: account?.onboarding_completed_at || null,
                });

                if (complete) {
                    response.cookies.set("wb_onboarding_done", "true", {
                        path: "/",
                        maxAge: 3600,
                        httpOnly: true,
                        secure: process.env.NODE_ENV === "production",
                        sameSite: "lax",
                    });
                }

                if (!complete && path !== "/onboarding") {
                    return withCookies(NextResponse.redirect(new URL("/onboarding", request.url)), response);
                }

                if (complete && path === "/onboarding") {
                    return withCookies(NextResponse.redirect(new URL("/dashboard", request.url)), response);
                }

                if (path === "/dashboard") {
                    const rolePath = account?.role === "ADMIN" ? "admin" : account?.role === "EMPLOYER" ? "employer" : "seeker";
                    return withCookies(NextResponse.redirect(new URL(`/dashboard/${rolePath}`, request.url)), response);
                }
            } else {
                console.error(`[middleware] accountError for user ${user.id}:`, accountError);
            }
        }
    }

    // Redirect logged-in users away from /login and /register
    if (isAuthGate && user) {
        return withCookies(NextResponse.redirect(new URL("/dashboard", request.url)), response);
    }

    if (path === "/login" && !user) {
        response.cookies.delete("last-active");
    }

    // Experiment assignments
    if (!request.cookies.get("wb_exp_onboarding")) {
        const variant = Math.random() < 0.5 ? "A" : "B";
        response.cookies.set("wb_exp_onboarding", variant, {
            path: "/",
            maxAge: 60 * 60 * 24 * 30,
            sameSite: "lax",
        });
    }

    if (process.env.NODE_ENV === "development") {
        const duration = Date.now() - start;
        if (duration > 500) {
            console.log(`[middleware.ts] ${path} took ${duration}ms`);
        }
    }

    return response;
}

function withCookies(to: NextResponse, from: NextResponse) {
    from.cookies.getAll().forEach((c) => to.cookies.set(c.name, c.value, c));
    return to;
}

export const config = {
    matcher: [
        /*
         * Match all routes EXCEPT:
         * - _next/static  (static assets)
         * - _next/image   (Next.js image optimisation)
         * - _next/data    (RSC server-component data fetches — these are internal and
         *                  do not need middleware auth; each page's Server Component
         *                  already validates the session independently)
         * - favicon.ico and common static media extensions
         */
        "/((?!_next/static|_next/image|_next/data|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
    ],
};
