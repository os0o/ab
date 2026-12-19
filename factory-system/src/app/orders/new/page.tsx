import Shell from "@/components/Shell";
import OrderForm from "@/components/OrderForm";
import { requireUser } from "@/lib/auth";
import { loadOrderFormProps } from "@/lib/formData";

export default async function NewOrderPage() {
  const user = await requireUser(["SALES", "PRODUCTION_MANAGER"]);
  const props = await loadOrderFormProps();
  return (
    <Shell user={user}>
      <h1 className="h1">تنزيل أوردر جديد</h1>
      <OrderForm {...props} />
    </Shell>
  );
}
