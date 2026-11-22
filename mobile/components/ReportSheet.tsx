import { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { BrandButton, ErrorText, GhostButton } from "@/components/ui";
import { api } from "@/lib/api";
import { radius, useColors } from "@/lib/theme";

const REASONS = [
  { value: "spam", label: "Spam or scam" },
  { value: "harassment", label: "Harassment or bullying" },
  { value: "hate", label: "Hate speech" },
  { value: "sexual", label: "Sexual content" },
  { value: "violence", label: "Violence or threats" },
  { value: "impersonation", label: "Pretending to be someone else" },
  { value: "other", label: "Something else" },
];

type Target = { target_type: "review"; review_id: number } | { target_type: "user"; username: string };

/** Report a review or an account to the moderators, with a reason and an optional note. */
export default function ReportSheet({ target, what, visible, onClose }: { target: Target; what: string; visible: boolean; onClose: () => void }) {
  const c = useColors();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  const close = () => {
    setReason("");
    setNote("");
    setState("idle");
    setError("");
    onClose();
  };

  async function send() {
    setState("sending");
    setError("");
    try {
      await api.report(target, reason, note.trim());
      setState("sent");
    } catch (err: any) {
      setError(err.message);
      setState("idle");
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable onPress={close} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} accessibilityLabel="Close" />
      <View style={{ backgroundColor: c.card, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: 20, paddingBottom: 36, gap: 12 }}>
        {state === "sent" ? (
          <>
            <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>Thanks for letting us know</Text>
            <Text style={{ color: c.muted }}>A moderator will look at this {what}. They won't find out who reported them.</Text>
            <BrandButton title="Done" onPress={close} />
          </>
        ) : (
          <>
            <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>Report this {what}</Text>
            {REASONS.map((r) => (
              <Pressable
                key={r.value}
                onPress={() => setReason(r.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: reason === r.value }}
                style={{ borderWidth: 1, borderColor: reason === r.value ? c.primary : c.border, backgroundColor: reason === r.value ? c.secondary : "transparent", borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 }}
              >
                <Text style={{ color: c.foreground, fontWeight: reason === r.value ? "700" : "400" }}>{r.label}</Text>
              </Pressable>
            ))}
            <TextInput value={note} onChangeText={setNote} placeholder="Anything else? (optional)" placeholderTextColor={c.muted} maxLength={500}
              style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: 12, color: c.foreground }} />
            {!!error && <ErrorText>{error}</ErrorText>}
            <BrandButton title="Send report" onPress={send} busy={state === "sending"} disabled={!reason} />
            <GhostButton title="Cancel" onPress={close} />
          </>
        )}
      </View>
    </Modal>
  );
}
