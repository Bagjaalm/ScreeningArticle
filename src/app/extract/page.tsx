"use client";
import { FilePlus2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { RequireAuth } from "@/components/auth";
import { Button, Empty, Input, Label, Modal, Spinner, Textarea, toast } from "@/components/ui";
import { createProject, deleteProject, listProjects } from "@/lib/extract/api";

type Row = Awaited<ReturnType<typeof listProjects>>[number];

function ProjectList() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await listProjects());
    } catch (e) {
      toast((e as Error).message, "error");
      setRows([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function create() {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const p = await createProject(title.trim(), desc.trim());
      router.push(`/extract/${p.id}`);
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(false);
    }
  }

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
        <div className="mb-2 flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Extraction projects</h1>
          <Button variant="primary" onClick={() => setOpen(true)}><FilePlus2 size={16} /> New project</Button>
        </div>
        <p className="mb-6 max-w-2xl text-stone-500">
          Read PDFs and pull out the key information by highlighting. A project stands on its own, so you can start here without screening first.
        </p>
        {rows === null ? (
          <div className="flex justify-center py-20"><Spinner /></div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white">
            <Empty title="No extraction projects yet" action={<Button variant="primary" onClick={() => setOpen(true)}>Create your first project</Button>}>
              Create a project, upload your PDFs, then highlight study design, sample, findings and anything else into colour-coded boxes.
            </Empty>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {rows.map((r) => (
              <li key={r.id} className="group relative">
                <Link href={`/extract/${r.id}`} className="block rounded-xl border border-stone-200 bg-white p-4 hover:border-brand-500">
                  <h2 className="pr-8 font-semibold">{r.title}</h2>
                  {r.description && <p className="mt-1 line-clamp-2 text-stone-500">{r.description}</p>}
                  <div className="mt-3 flex gap-4 text-xs text-stone-500">
                    <span>{r.ex_articles[0]?.count ?? 0} articles</span>
                    <span>Updated {new Date(r.updated_at).toLocaleDateString()}</span>
                  </div>
                </Link>
                <button
                  aria-label={`Delete ${r.title}`}
                  className="absolute right-3 top-3 rounded p-1.5 text-stone-400 opacity-0 hover:bg-rose-50 hover:text-rose-700 focus:opacity-100 group-hover:opacity-100"
                  onClick={async () => {
                    if (!window.confirm(`Delete "${r.title}" with all its PDFs and highlights? This cannot be undone.`)) return;
                    try {
                      await deleteProject(r.id);
                      load();
                    } catch (e) {
                      toast((e as Error).message, "error");
                    }
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New extraction project"
        footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!title.trim() || busy} onClick={create}>{busy ? <Spinner /> : null} Create</Button></>}
      >
        <div className="space-y-4">
          <div>
            <Label required>Title</Label>
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Digital reminders for hypertension adherence" onKeyDown={(e) => e.key === "Enter" && create()} />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Optional: your review question" />
          </div>
          <p className="text-xs text-stone-500">The project starts with three form templates (RCT, qualitative, cohort). You can change them or add your own boxes any time.</p>
        </div>
      </Modal>
    </>
  );
}

export default function ExtractPage() {
  return (
    <RequireAuth>
      <ProjectList />
    </RequireAuth>
  );
}
