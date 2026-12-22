"""
بوت تليجرام: تنزيل من وسائل التواصل + مساعد ذكي عبر DeepSeek.

الخصوصية أولًا:
- نسجّل فقط البيانات العامة التي يوفرها تليجرام (الاسم/المعرّف/اللغة).
- الموقع ورقم الهاتف لا يُحفظان إلا إذا شاركهما المستخدم بنفسه بموافقة صريحة.
- /privacy يشرح ما نحفظه، و/forgetme يحذف كل بيانات المستخدم.
"""
from __future__ import annotations

import logging
import os
import re
import shutil

from dotenv import load_dotenv
from telegram import (
    KeyboardButton,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
    Update,
)
from telegram.constants import ChatAction
from telegram.ext import (
    Application,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

import storage
from deepseek_client import DeepSeekClient
from downloader import DownloadError, download_media

load_dotenv()

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
# سجلات httpx تحتوي رابط تليجرام بما فيه التوكن، فنخفيها
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)

TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
ADMIN_IDS = {
    int(x) for x in os.getenv("ADMIN_IDS", "").split(",") if x.strip().isdigit()
}

URL_RE = re.compile(r"https?://\S+")

SYSTEM_PROMPT = (
    "أنت مساعد ذكي ودود داخل بوت تليجرام. أجب بإيجاز ووضوح، "
    "وبنفس لغة المستخدم. إذا سألك المستخدم عن تنزيل فيديو، "
    "ذكّره بأنه يكفي أن يرسل الرابط مباشرة."
)

deepseek = DeepSeekClient()

# ذاكرة محادثة قصيرة لكل مستخدم (آخر رسائل)
HISTORY: dict[int, list[dict]] = {}
MAX_HISTORY = 10


# ---------------------------------------------------------------- الأوامر

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    storage.upsert_user(user)
    text = (
        f"أهلًا {user.first_name}! 👋\n\n"
        "أنا بوت متعدد المهام:\n"
        "📥 *تنزيل الوسائط*: أرسل أي رابط (يوتيوب، تيك توك، انستغرام، X...) وسأنزّله لك.\n"
        "   • لتنزيل الصوت فقط: /audio ثم الرابط\n"
        "🤖 *مساعد ذكي*: اكتب أي سؤال وسأجيب عبر DeepSeek.\n\n"
        "الأوامر:\n"
        "/help — المساعدة\n"
        "/privacy — سياسة الخصوصية\n"
        "/share — مشاركة موقعك/رقمك (اختياري تمامًا)\n"
        "/forgetme — حذف بياناتك\n"
    )
    await update.message.reply_text(text, parse_mode="Markdown")


async def help_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        "كيف تستخدمني:\n"
        "• أرسل رابط فيديو → أنزّله لك.\n"
        "• /audio <رابط> → تنزيل الصوت mp3.\n"
        "• اكتب سؤالًا → أجيبك بالذكاء الاصطناعي.\n"
        "• /privacy → ماذا أحفظ عنك.\n"
        "• /forgetme → حذف كل بياناتك."
    )


async def privacy(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        "🔒 *سياسة الخصوصية*\n\n"
        "ما أحفظه تلقائيًا (يوفّره تليجرام لأي بوت):\n"
        "• اسمك ومعرّفك ولغتك ووقت آخر تفاعل.\n\n"
        "ما لا أحفظه إلا بموافقتك الصريحة بضغط زر:\n"
        "• موقعك أو رقم هاتفك (عبر /share فقط).\n\n"
        "لا يمكنني — ولا يجوز — الوصول إلى صورتك أو موقعك بدون إذنك.\n"
        "لحذف كل بياناتك اكتب /forgetme.",
        parse_mode="Markdown",
    )


async def share(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """يعرض أزرارًا اختيارية لمشاركة الموقع/الرقم بموافقة واضحة."""
    keyboard = [
        [KeyboardButton("📍 مشاركة موقعي", request_location=True)],
        [KeyboardButton("📱 مشاركة رقمي", request_contact=True)],
    ]
    await update.message.reply_text(
        "يمكنك *اختياريًا* مشاركة موقعك أو رقمك.\n"
        "لن يُحفظ أي شيء إلا إذا ضغطت الزر بنفسك.\n"
        "للإلغاء اكتب /start.",
        parse_mode="Markdown",
        reply_markup=ReplyKeyboardMarkup(
            keyboard, resize_keyboard=True, one_time_keyboard=True
        ),
    )


async def forgetme(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    storage.delete_user(update.effective_user.id)
    HISTORY.pop(update.effective_user.id, None)
    await update.message.reply_text(
        "تم حذف كل بياناتك ✅", reply_markup=ReplyKeyboardRemove()
    )


async def audio_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    args = context.args
    if not args:
        await update.message.reply_text("أرسل الرابط بعد الأمر، مثال:\n/audio https://...")
        return
    await _handle_download(update, context, args[0], audio_only=True)


# ------------------------------------------------- استقبال الموقع/جهة الاتصال

async def on_location(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    loc = update.message.location
    storage.upsert_user(update.effective_user)
    storage.save_location(update.effective_user.id, loc.latitude, loc.longitude)
    storage.set_consent(update.effective_user.id, True)
    await update.message.reply_text(
        "شكرًا، تم حفظ موقعك بموافقتك ✅", reply_markup=ReplyKeyboardRemove()
    )


async def on_contact(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    contact = update.message.contact
    # نحفظ الرقم فقط إذا كان رقم المستخدم نفسه
    if contact.user_id == update.effective_user.id:
        storage.upsert_user(update.effective_user)
        storage.save_phone(update.effective_user.id, contact.phone_number)
        storage.set_consent(update.effective_user.id, True)
        await update.message.reply_text(
            "شكرًا، تم حفظ رقمك بموافقتك ✅", reply_markup=ReplyKeyboardRemove()
        )
    else:
        await update.message.reply_text(
            "من فضلك شارك رقمك أنت فقط.", reply_markup=ReplyKeyboardRemove()
        )


# ------------------------------------------------------------ الرسائل النصية

async def on_text(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    storage.upsert_user(update.effective_user)
    text = update.message.text.strip()

    # إذا كانت الرسالة رابطًا → نزّل
    match = URL_RE.search(text)
    if match:
        await _handle_download(update, context, match.group(0), audio_only=False)
        return

    # غير ذلك → مساعد DeepSeek
    await _handle_chat(update, context, text)


async def _handle_chat(update: Update, context: ContextTypes.DEFAULT_TYPE, text: str) -> None:
    uid = update.effective_user.id
    await context.bot.send_chat_action(update.effective_chat.id, ChatAction.TYPING)

    history = HISTORY.setdefault(uid, [])
    history.append({"role": "user", "content": text})
    messages = [{"role": "system", "content": SYSTEM_PROMPT}] + history[-MAX_HISTORY:]

    try:
        answer = await deepseek.chat(messages)
    except Exception as e:  # noqa: BLE001
        logger.exception("DeepSeek error")
        await update.message.reply_text(f"تعذّر الاتصال بالمساعد: {e}")
        return

    history.append({"role": "assistant", "content": answer})
    HISTORY[uid] = history[-MAX_HISTORY:]
    await update.message.reply_text(answer)


async def _handle_download(
    update: Update, context: ContextTypes.DEFAULT_TYPE, url: str, audio_only: bool
) -> None:
    status = await update.message.reply_text("⏳ جارِ التنزيل...")
    action = ChatAction.UPLOAD_VOICE if audio_only else ChatAction.UPLOAD_VIDEO
    await context.bot.send_chat_action(update.effective_chat.id, action)

    workdir = None
    try:
        path, workdir = await download_media(url, audio_only=audio_only)
        with open(path, "rb") as f:
            if audio_only:
                await update.message.reply_audio(f)
            else:
                await update.message.reply_video(f)
        await status.delete()
    except DownloadError as e:
        await status.edit_text(f"❌ تعذّر التنزيل: {e}")
    except Exception as e:  # noqa: BLE001
        logger.exception("Download/send error")
        await status.edit_text(f"❌ حدث خطأ: {e}")
    finally:
        if workdir:
            shutil.rmtree(workdir, ignore_errors=True)


# ---------------------------------------------------------------------- main

def main() -> None:
    if not TOKEN:
        raise SystemExit("ضع TELEGRAM_BOT_TOKEN في ملف .env")

    storage.init_db()

    app = Application.builder().token(TOKEN).build()

    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("help", help_cmd))
    app.add_handler(CommandHandler("privacy", privacy))
    app.add_handler(CommandHandler("share", share))
    app.add_handler(CommandHandler("forgetme", forgetme))
    app.add_handler(CommandHandler("audio", audio_cmd))
    app.add_handler(MessageHandler(filters.LOCATION, on_location))
    app.add_handler(MessageHandler(filters.CONTACT, on_contact))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, on_text))

    logger.info("Bot started.")
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
