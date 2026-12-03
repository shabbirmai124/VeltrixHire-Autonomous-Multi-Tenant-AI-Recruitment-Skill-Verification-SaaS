import { AuthForm } from "@/components/AuthForm";
import { isSupabaseConfigured } from "@/lib/config";

export default function SignupPage() {
  return (
    <div className="py-6">
      <AuthForm mode="signup" supabaseConfigured={isSupabaseConfigured()} />
    </div>
  );
}
