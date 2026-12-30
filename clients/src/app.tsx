import {
  useState,
  useEffect,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronRight,
  Clock,
  LockKeyhole,
  Plus,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  openWorkspace,
  sample,
  save,
  score,
  stages,
  storageKey,
  type Candidate,
  type Role,
  type Stage,
  type Session,
} from "./workspace";
import "./style.css";

function Brand() {
  return (
    <div className="brand">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M1 6h6l10 18-3 5zM10 6h6l4 7-3 5zM25 6h6L19 27l-3-5z"
          fill="#50e3ce"
        />
      </svg>
      VeltrixHire
    </div>
  );
}

function Gate({ enter }: { enter: (session: Session) => void }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const stored = localStorage.getItem(storageKey);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const password = String(data.get("password"));
    if (!stored && (!name || password !== data.get("confirm"))) {
      setError("Enter a workspace name and two matching passphrases.");
      return;
    }
    setLoading(true);
    try {
      const next = await openWorkspace(password, name, stored);
      if (!stored) await save(next);
      enter(next);
    } catch {
      setError(
        stored
          ? "Could not unlock this workspace. Check your passphrase."
          : "Could not save. Check available device storage.",
      );
      setLoading(false);
    }
  }
  return (
    <main className="gate grid">
      <form className="panel" onSubmit={submit}>
        <Brand />
        <p className="accent">
          <ShieldCheck /> Offline edition
        </p>
        <h1>
          {stored ? "Unlock your workspace" : "Create a hiring workspace"}
        </h1>
        <p>
          Roles, scores and notes stay on this device. Data is encrypted with
          your passphrase. There is no account recovery or cloud backup.
        </p>
        {!stored && (
          <label>
            Workspace name
            <input
              name="name"
              required
              maxLength={80}
              placeholder="Company or team"
            />
          </label>
        )}
        <label>
          Passphrase
          <input
            name="password"
            type="password"
            minLength={12}
            required
            autoComplete={stored ? "current-password" : "new-password"}
            placeholder="At least 12 characters"
          />
        </label>
        {!stored && (
          <label>
            Confirm passphrase
            <input
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={loading} className="primary">
          {loading ? "Opening…" : stored ? "Unlock" : "Create workspace"}{" "}
          <ChevronRight />
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => enter(sample())}
        >
          Explore sample workspace
        </button>
      </form>
    </main>
  );
}

function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button onClick={close} aria-label="Close">
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}

const pages = ["Pipelines", "Talent pool", "Analytics", "Activity"];
const icons = [BriefcaseBusiness, Users, ChartNoAxesCombined, Clock];

function Desk({ initial, leave }: { initial: Session; leave: () => void }) {
  const [workspace, setWorkspace] = useState(initial.workspace);
  const [page, setPage] = useState(0);
  const [roleId, setRoleId] = useState(workspace.roles[0]?.id);
  const [filter, setFilter] = useState("");
  const [stage, setStage] = useState("");
  const [modal, setModal] = useState<"role" | "person" | "delete" | null>(null);
  const [person, setPerson] = useState<Candidate>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const role = workspace.roles.find((job) => job.id === roleId);
  const all = workspace.roles.flatMap((job) =>
    job.people.map((candidate) => ({ job, candidate })),
  );
  const pool = page === 0 ? all.filter((row) => row.job.id === roleId) : all;
  const list = pool
    .filter(
      ({ candidate: c, job }) =>
        (!stage || c.stage === stage) &&
        [c.name, c.email, c.skills, job.title]
          .join(" ")
          .toLowerCase()
          .includes(filter.toLowerCase().trim()),
    )
    .sort((a, b) => (score(b.candidate) ?? -1) - (score(a.candidate) ?? -1));
  const comparison = pool.filter((row) => selected.includes(row.candidate.id));
  const close = () => {
    if (!saving) {
      setModal(null);
      setError("");
    }
  };
  function showPerson(job: Role, candidate?: Candidate) {
    setRoleId(job.id);
    setPerson(candidate);
    setError("");
    setModal("person");
  }
  function navigate(i: number) {
    setPage(i);
    setFilter("");
    setStage("");
    setSelected([]);
  }
  useEffect(() => {
    if (!initial.key) return;
    let timer: ReturnType<typeof setTimeout>;
    function reset() {
      clearTimeout(timer);
      timer = setTimeout(leave, 10 * 60 * 1000);
    }
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [initial.key, leave]);

  async function commit(roles: Role[], message: string) {
    const next = {
      ...workspace,
      roles,
      history: [
        new Date().toLocaleString() + " · " + message,
        ...workspace.history,
      ].slice(0, 150),
    };
    setSaving(true);
    try {
      await save({ ...initial, workspace: next });
      setWorkspace(next);
      setError("");
      setModal(null);
      return true;
    } catch {
      setError("Save failed. Free some device space and retry.");
      return false;
    } finally {
      setSaving(false);
    }
  }
  async function addRole(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const title = String(values.get("title")).trim();
    if (!title) return setError("Enter a role title.");
    const job = {
      id: crypto.randomUUID(),
      title,
      location: String(values.get("location")).trim(),
      active: true,
      people: [],
    };
    if (await commit([...workspace.roles, job], "Created " + title)) {
      setRoleId(job.id);
      navigate(0);
    }
  }
  function updateRole(updated: Role, message: string) {
    return commit(
      workspace.roles.map((job) => (job.id === updated.id ? updated : job)),
      message,
    );
  }
  async function record(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!role) return;
    const data = new FormData(e.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    if (!value("name")) return setError("Enter a candidate name.");
    if (
      value("email") &&
      role.people.some(
        (c) =>
          c.id !== person?.id &&
          c.email.toLowerCase() === value("email").toLowerCase(),
      )
    )
      return setError("This email is already in the role.");
    const entry: Candidate = {
      id: person?.id ?? crypto.randomUUID(),
      name: value("name"),
      email: value("email"),
      skills: value("skills"),
      stage: value("stage") as Stage,
      notes: value("notes"),
      evidence: person?.evidence ?? "",
      resume: value("resume") ? Number(value("resume")) : null,
      assessment: value("assessment") ? Number(value("assessment")) : null,
    };
    const people = [...role.people.filter((c) => c.id !== entry.id), entry];
    if (
      await updateRole(
        { ...role, people },
        (person ? "Updated" : "Added") + " a candidate · " + role.title,
      )
    ) {
      setFilter("");
      setStage("");
    }
  }
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav>
          {pages.map((name, index) => {
            const Icon = icons[index];
            return (
              <button
                key={name}
                aria-pressed={page === index}
                onClick={() => navigate(index)}
              >
                <Icon />
                {name}
              </button>
            );
          })}
        </nav>
        <p className="accent">
          <ShieldCheck />
          {initial.key ? "Encrypted on device" : "Temporary demo"}
        </p>
      </aside>
      <main>
        <header className="top">
          <span>{workspace.name}</span>
          <button onClick={leave} disabled={saving}>
            <LockKeyhole />
            {initial.key ? "Lock" : "Exit demo"}
          </button>
        </header>
        <div className="content">
          {!initial.key && (
            <p className="notice">
              Sample data · Changes are discarded when you exit.
            </p>
          )}
          <header>
            <h1>{pages[page]}</h1>
            <button className="primary" onClick={() => setModal("role")}>
              <Plus /> New role
            </button>
          </header>
          {error && !modal && <p role="alert">{error}</p>}
          {page === 0 && (
            <div className="rolelist">
              {workspace.roles.map((job) => (
                <button
                  key={job.id}
                  aria-pressed={roleId === job.id}
                  onClick={() => {
                    setRoleId(job.id);
                    navigate(0);
                  }}
                >
                  {job.title}
                  <small>
                    {job.active ? job.location || "Active" : "Paused"} ·{" "}
                    {job.people.length} applicants
                  </small>
                </button>
              ))}
            </div>
          )}
          {page < 2 && (
            <>
              {page === 0 && !role ? (
                <section className="panel">
                  <h2>Start with a role</h2>
                  <p>
                    Add the position you are hiring for, then record candidates
                    and interview feedback.
                  </p>
                </section>
              ) : (
                <>
                  <section className="panel">
                    {page === 0 && role && (
                      <header>
                        <h2>{role.title}</h2>
                        <div className="buttons">
                          <button
                            disabled={saving}
                            onClick={() =>
                              updateRole(
                                { ...role, active: !role.active },
                                (role.active ? "Paused " : "Resumed ") +
                                  role.title,
                              )
                            }
                          >
                            {role.active ? "Pause" : "Resume"}
                          </button>
                          <button
                            disabled={!role.active}
                            onClick={() => showPerson(role)}
                          >
                            <Plus /> Add candidate
                          </button>
                        </div>
                      </header>
                    )}
                    <div className="filters">
                      <label>
                        <Search />
                        <input
                          aria-label="Search candidates"
                          placeholder="Search by name, role or skill"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        />
                      </label>
                      <select
                        aria-label="Stage filter"
                        value={stage}
                        onChange={(e) => setStage(e.target.value)}
                      >
                        <option value="">All stages</option>
                        {stages.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <p>
                      {list.length} candidates · Select up to three to compare
                    </p>
                    {list.map(({ job, candidate: c }) => (
                      <div className="row" key={c.id}>
                        <input
                          type="checkbox"
                          aria-label={"Compare " + c.name}
                          checked={selected.includes(c.id)}
                          disabled={
                            selected.length >= 3 && !selected.includes(c.id)
                          }
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, c.id]
                                : selected.filter((id) => id !== c.id),
                            )
                          }
                        />
                        <button
                          className="person"
                          onClick={() => showPerson(job, c)}
                        >
                          <span>
                            {c.name}
                            <small>
                              {page === 1
                                ? job.title
                                : c.skills || "No skills listed"}
                            </small>
                          </span>
                          <span className="status">{c.stage}</span>
                          <b>{score(c)?.toFixed(1) ?? "—"}</b>
                          <ChevronRight />
                        </button>
                      </div>
                    ))}
                    {!list.length && (
                      <p>
                        {pool.length
                          ? "No matches. Try another search or stage."
                          : "No applicants here yet."}
                      </p>
                    )}
                  </section>
                  {comparison.length > 0 && (
                    <section className="panel">
                      <h2>Candidate comparison</h2>
                      <div className="compare">
                        {comparison.map(({ candidate: c }) => (
                          <article key={c.id}>
                            <h3>{c.name}</h3>
                            <p>Résumé · {c.resume ?? "Pending"}</p>
                            <p>Technical · {c.assessment ?? "Pending"}</p>
                            <b>Overall · {score(c)?.toFixed(1) ?? "Pending"}</b>
                            <p>{c.notes}</p>
                          </article>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}
          {page === 2 && (
            <section className="panel grid">
              <h2>
                <Activity /> Pipeline distribution
              </h2>
              <p>
                {all.length} applicants ·{" "}
                {workspace.roles.filter((j) => j.active).length} active roles
              </p>
              {stages.map((s) => {
                const count = all.filter(
                  ({ candidate: c }) => c.stage === s,
                ).length;
                return (
                  <div className="metric" key={s}>
                    <header>
                      <span>{s}</span>
                      <b>{count}</b>
                    </header>
                    <progress max={all.length || 1} value={count} />
                  </div>
                );
              })}
            </section>
          )}
          {page === 3 && (
            <section className="panel">
              <h2>Recent changes</h2>
              <p>Last 150 workspace actions on this device.</p>
              {workspace.history.length ? (
                workspace.history.map((line, i) => (
                  <div className="event" key={i}>
                    {line}
                  </div>
                ))
              ) : (
                <p>No changes yet.</p>
              )}
            </section>
          )}
        </div>
      </main>
      {modal === "role" && (
        <Modal title="New role" close={close}>
          <form onSubmit={addRole}>
            <label>
              Role title
              <input name="title" required maxLength={120} />
            </label>
            <label>
              Location
              <input name="location" maxLength={80} />
            </label>
            {error && <p role="alert">{error}</p>}
            <button disabled={saving} className="primary">
              Save role
            </button>
          </form>
        </Modal>
      )}
      {modal === "person" && (
        <Modal
          title={person ? "Candidate review" : "Add candidate"}
          close={close}
        >
          <form onSubmit={record}>
            <label>
              Name
              <input
                name="name"
                required
                defaultValue={person?.name}
                maxLength={100}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                name="email"
                defaultValue={person?.email}
                maxLength={254}
              />
            </label>
            <label>
              Skills
              <input
                name="skills"
                defaultValue={person?.skills}
                maxLength={400}
              />
            </label>
            <label>
              Stage
              <select name="stage" defaultValue={person?.stage}>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <div className="scores">
              <label>
                Résumé · 40%
                <input
                  name="resume"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  placeholder="0–100"
                  defaultValue={person?.resume ?? ""}
                />
              </label>
              <label>
                Technical · 60%
                <input
                  name="assessment"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  placeholder="0–100"
                  defaultValue={person?.assessment ?? ""}
                />
              </label>
            </div>
            <small>
              Enter reviewer scores. Both scores are needed for a weighted
              total.
            </small>
            {person?.evidence && (
              <details>
                <summary>Sample assessment evidence</summary>
                <p>{person.evidence}</p>
              </details>
            )}
            <label>
              Interview notes
              <textarea
                name="notes"
                rows={4}
                defaultValue={person?.notes}
                maxLength={5000}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button disabled={saving} className="primary">
              Save candidate
            </button>
            {person && (
              <button
                type="button"
                className="danger"
                onClick={() => setModal("delete")}
              >
                Remove candidate
              </button>
            )}
          </form>
        </Modal>
      )}
      {modal === "delete" && role && person && (
        <Modal title="Remove candidate?" close={close}>
          <p>
            Remove {person.name} and their notes from this role permanently?
          </p>
          <div className="buttons">
            <button onClick={close}>Cancel</button>
            <button
              disabled={saving}
              className="danger"
              onClick={async () => {
                if (
                  await updateRole(
                    {
                      ...role,
                      people: role.people.filter((c) => c.id !== person.id),
                    },
                    "Removed a candidate · " + role.title,
                  )
                )
                  setSelected(selected.filter((id) => id !== person.id));
              }}
            >
              Confirm removal
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </div>
  );
}

function App() {
  const [session, setSession] = useState<Session>();
  return session ? (
    <Desk initial={session} leave={() => setSession(undefined)} />
  ) : (
    <Gate enter={setSession} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
