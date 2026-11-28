import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/authHelper";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: "Document ID is required" }, { status: 400 });
    }

    const existing = await db.userDocument.findFirst({
      where: { id, userAccountId: user.id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Document not found or unauthorized" }, { status: 404 });
    }

    await db.userDocument.delete({ where: { id: existing.id } });

    return NextResponse.json({ success: true, id: existing.id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to delete document";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
