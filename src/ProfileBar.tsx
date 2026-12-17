import { useState } from "react";
import { createProfile, deleteProfile, switchProfile, updateProfile, type Profile } from "./store";

/** Pick, add, rename or delete build profiles. */
export function ProfileBar({ profile, profiles }: { profile: Profile; profiles: Profile[] }) {
  const [renaming, setRenaming] = useState(false);
  return (
    <div className="profile-bar">
      <span className="muted">Build</span>
      {renaming ? (
        <input
          autoFocus
          defaultValue={profile.name}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name) updateProfile((p) => (p.name = name));
            setRenaming(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
      ) : (
        <select value={profile.id} onChange={(e) => switchProfile(e.target.value)}>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      <button onClick={() => setRenaming(true)}>Rename</button>
      <button onClick={() => createProfile(`Build ${profiles.length + 1}`)}>New</button>
      {profiles.length > 1 && (
        <button
          onClick={() => {
            if (window.confirm(`Delete the build "${profile.name}" and everything saved in it?`)) deleteProfile(profile.id);
          }}
        >
          Delete
        </button>
      )}
    </div>
  );
}
