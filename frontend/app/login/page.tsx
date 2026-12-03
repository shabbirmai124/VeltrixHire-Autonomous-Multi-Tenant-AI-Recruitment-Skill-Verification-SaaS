import { AuthForm } from "@/components/AuthForm";
import { isSupabaseConfigured } from "@/lib/config";

export default function LoginPage() {
  return (
    <div className="py-6">
      <AuthForm mode="login" supabaseConfigured={isSupabaseConfigured()} />
    </div>
  );
}
