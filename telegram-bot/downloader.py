"""تنزيل الفيديو/الصوت من روابط التواصل الاجتماعي باستخدام yt-dlp."""
from __future__ import annotations

import asyncio
import os
import tempfile
import uuid

import yt_dlp

# حد أقصى لحجم الملف الذي يسمح به تليجرام للبوتات (50 ميجابايت)
TELEGRAM_MAX_BYTES = 50 * 1024 * 1024


class DownloadError(Exception):
    pass


def _download_sync(url: str, workdir: str, audio_only: bool) -> str:
    out_tmpl = os.path.join(workdir, f"{uuid.uuid4().hex}.%(ext)s")
    ydl_opts = {
        "outtmpl": out_tmpl,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        # نختار صيغة بحجم معقول لتناسب حد تليجرام
        "format": "bestaudio/best" if audio_only else "best[filesize<48M]/best",
        "max_filesize": TELEGRAM_MAX_BYTES,
    }
    if audio_only:
        ydl_opts["postprocessors"] = [
            {"key": "FFmpegExtractAudio", "preferredcodec": "mp3", "preferredquality": "192"}
        ]

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            filename = ydl.prepare_filename(info)
            if audio_only:
                base, _ = os.path.splitext(filename)
                filename = base + ".mp3"
    except yt_dlp.utils.DownloadError as e:
        raise DownloadError(str(e))

    if not os.path.exists(filename):
        # قد يكون اسم الملف اختلف بعد المعالجة: نبحث عن أي ملف ناتج
        files = [
            os.path.join(workdir, f)
            for f in os.listdir(workdir)
        ]
        if not files:
            raise DownloadError("لم يُنشأ أي ملف بعد التنزيل.")
        filename = max(files, key=os.path.getctime)

    size = os.path.getsize(filename)
    if size > TELEGRAM_MAX_BYTES:
        raise DownloadError(
            f"حجم الملف ({size // (1024*1024)}MB) أكبر من حد تليجرام (50MB)."
        )
    return filename


async def download_media(url: str, audio_only: bool = False) -> tuple[str, str]:
    """ينزّل الوسائط ويعيد (مسار_الملف, مجلد_العمل).
    يجب على المستدعي حذف مجلد العمل بعد الإرسال."""
    workdir = tempfile.mkdtemp(prefix="dl_")
    loop = asyncio.get_running_loop()
    path = await loop.run_in_executor(None, _download_sync, url, workdir, audio_only)
    return path, workdir
