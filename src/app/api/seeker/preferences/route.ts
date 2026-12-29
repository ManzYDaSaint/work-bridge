import { validateAuth } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";

export async function GET() {
    const auth = await validateAuth(["JOB_SEEKER"]);
    if (auth.error) return auth.error;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
        .from("notification_preferences")
        .select("employment_types, districts, job_categories")
        .eq("seeker_id", auth.userId)
        .maybeSingle();

    if (error && error.code !== "PGRST116") {
        return NextResponse.json({ error: "Failed to load preferences" }, { status: 500 });
    }

    return NextResponse.json({
        preferredWorkModes: [],
        preferredJobTypes: data?.employment_types || [],
        preferredLocations: data?.districts || [],
        preferredSkills: data?.job_categories || [],
    });
}

export async function PUT(request: Request) {
    const auth = await validateAuth(["JOB_SEEKER"]);
    if (auth.error) return auth.error;

    const body = await request.json();
    const supabase = await createSupabaseServerClient();

    const { error } = await supabase
        .from("notification_preferences")
        .upsert({
            seeker_id: auth.userId,
            employment_types: body.preferredJobTypes || [],
            districts: body.preferredLocations || [],
            job_categories: body.preferredSkills || [],
        }, { onConflict: "seeker_id" });

    if (error) {
        return NextResponse.json({ error: "Failed to save preferences" }, { status: 500 });
    }

    // Refresh the dashboard and matching logic
    revalidatePath("/", "layout");
    revalidatePath("/dashboard/seeker");

    return NextResponse.json({ success: true });
}


export const dynamic = "force-dynamic";
