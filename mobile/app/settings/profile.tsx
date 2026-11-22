import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import { Note, SettingsScreen } from "@/components/SettingsKit";
import { BrandButton, ErrorText, Field } from "@/components/ui";
import { api, type Profile } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/lib/theme";

/** Edit your display name and bio. (Your Top 4 is kept as it is.) */
export default function EditProfile() {
  const c = useColors();
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    api
      .profile(user.username)
      .then((p) => {
        setProfile(p);
        setName(p.display_name);
        setBio(p.bio);
      })
      .catch((err) => setError(err.message));
  }, [user]);

  const save = async () => {
    if (!profile) return;
    setBusy(true);
    setError("");
    try {
      await api.updateProfile(name.trim(), bio.trim(), profile.favorite_albums);
      router.canGoBack() ? router.back() : router.replace("/settings");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title="Edit profile">
      {!profile && !error ? (
        <ActivityIndicator color={c.primary} />
      ) : (
        <>
          <Note>Your username, @{user?.username}, can't be changed.</Note>
          <Field label="Display name" value={name} onChangeText={setName} maxLength={40} autoCapitalize="words" placeholder={user?.username} />
          <Field
            label={`Bio (${bio.length}/280)`}
            value={bio}
            onChangeText={setBio}
            maxLength={280}
            multiline
            autoCapitalize="sentences"
            autoCorrect
            placeholder="A few words about your taste in music"
            style={{ height: 120, paddingTop: 12, textAlignVertical: "top" }}
          />
          {!!error && <ErrorText>{error}</ErrorText>}
          <BrandButton title="Save" onPress={save} busy={busy} disabled={!profile} />
        </>
      )}
    </SettingsScreen>
  );
}
