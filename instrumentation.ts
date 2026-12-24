// 启动和后续每小时检查一次，不依赖用户当天是否进入 Moments。
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { scheduleCleanup } = await import("./modules/daily/image-files");
    scheduleCleanup();
  }
}
