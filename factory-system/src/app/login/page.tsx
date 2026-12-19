import LoginForm from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm space-y-4">
        <h1 className="h1 text-center">🏭 نظام المصنع</h1>
        <LoginForm />
      </div>
    </div>
  );
}
