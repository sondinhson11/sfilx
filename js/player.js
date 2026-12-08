/**
 * SFlix Video Player Module with Plyr.js & Hls.js Integration
 * Hỗ trợ: tự phục hồi lỗi HLS (giới hạn 3 lần), tự chuyển tập, lưu mốc thời gian
 */
const PlayerController = {
  playerInstance: null,
  hlsInstance: null,
  lastSavedSecond: 0,
  hlsRetryCount: 0,
  maxHlsRetries: 3,

  init() {
    const videoElement = document.getElementById('player');
    if (!videoElement) return;

    this.playerInstance = new Plyr(videoElement, {
      iconUrl: 'https://cdn.jsdelivr.net/npm/plyr@3.7.8/dist/plyr.svg',
      controls: [
        'play-large', 'play', 'progress', 'current-time', 'duration',
        'mute', 'volume', 'captions', 'settings', 'pip', 'airplay', 'fullscreen'
      ],
      keyboard: { focused: false, global: false }
    });

    // Lưu mốc thời gian mỗi 5 giây
    this.playerInstance.on('timeupdate', () => {
      const current = Math.floor(this.playerInstance.currentTime || 0);
      if (current > 0 && Math.abs(current - this.lastSavedSecond) >= 5) {
        this.lastSavedSecond = current;
        if (window.app?.saveWatchHistory) {
          window.app.saveWatchHistory(current);
        }
      }
    });

    // Tự động chuyển tập tiếp theo khi xem hết tập
    this.playerInstance.on('ended', () => {
      if (window.app?.nextEpisode) {
        window.app.nextEpisode();
      }
    });

    const qualitySelect = document.getElementById('video-quality');
    if (qualitySelect) {
      qualitySelect.addEventListener('change', () => {
        if (this.hlsInstance) {
          this.hlsInstance.currentLevel = Number(qualitySelect.value);
        }
      });
    }
  },

  isEmbedActive() {
    const embedElement = document.getElementById('player-embed');
    return Boolean(embedElement && !embedElement.classList.contains('hidden'));
  },

  loadStream(streamUrl, startTime = 0) {
    const videoElement = document.getElementById('player');
    const embedElement = document.getElementById('player-embed');
    if (!videoElement || !embedElement) return;

    this.clearStream();
    this.lastSavedSecond = startTime;
    this.hlsRetryCount = 0;

    let url;
    try {
      url = new URL(streamUrl);
    } catch {
      throw new Error('Đường dẫn phát phim không hợp lệ.');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error('Nguồn phát phim không dùng giao thức được hỗ trợ.');
    }

    const isHls = /\.m3u8(?:$|[?#])/i.test(url.href);
    if (!isHls && !/\.(?:mp4|webm|ogg)(?:$|[?#])/i.test(url.href)) {
      this.setQualityOptions([], false, 'Không áp dụng cho nguồn này');
      embedElement.src = url.href;
      embedElement.classList.remove('hidden');
      videoElement.closest('.plyr')?.classList.add('hidden');
      return;
    }

    this.setQualityOptions([], true);

    if (window.Hls?.isSupported() && isHls) {
      const hls = new Hls({ autoStartLoad: true });
      hls.loadSource(url.href);
      hls.attachMedia(videoElement);
      this.hlsInstance = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        this.hlsRetryCount = 0;
        const levels = hls.levels
          .map((level, index) => ({ height: level.height, index }))
          .filter(level => level.height > 0)
          .sort((a, b) => b.height - a.height);
        const uniqueLevels = levels.filter((level, index) =>
          levels.findIndex(candidate => candidate.height === level.height) === index
        );
        this.setQualityOptions(uniqueLevels, false);
        if (startTime > 0) videoElement.currentTime = startTime;
        videoElement.play().catch(() => {});
      });

      hls.on(Hls.Events.FRAG_LOADED, () => {
        this.hlsRetryCount = 0;
      });

      // Tự phục hồi lỗi tối đa 3 lần
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;

        if (this.hlsRetryCount < this.maxHlsRetries) {
          this.hlsRetryCount++;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            return;
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
        }

        this.setQualityOptions([], false, 'Lỗi nguồn phát');
        if (window.app?.setWatchStatus) {
          window.app.setWatchStatus('Nguồn phát bị gián đoạn. Vui lòng thử chọn server khác.', 'error');
        }
        hls.destroy();
        this.hlsInstance = null;
      });
    } else {
      if (isHls && !videoElement.canPlayType('application/vnd.apple.mpegurl')) {
        this.setQualityOptions([], false, 'Trình duyệt không hỗ trợ HLS');
        throw new Error('Trình duyệt này không hỗ trợ phát HLS.');
      }
      this.setQualityOptions([], false, isHls ? 'Tự động' : 'Không áp dụng');
      videoElement.src = url.href;
      if (startTime > 0) {
        videoElement.addEventListener('loadedmetadata', () => {
          videoElement.currentTime = startTime;
        }, { once: true });
      }
      videoElement.play().catch(() => {});
    }
  },

  clearStream() {
    const videoElement = document.getElementById('player');
    const embedElement = document.getElementById('player-embed');
    if (!videoElement || !embedElement) return;

    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }
    if (this.playerInstance) this.playerInstance.pause();
    videoElement.pause();
    videoElement.removeAttribute('src');
    videoElement.load();
    embedElement.src = 'about:blank';
    embedElement.classList.add('hidden');
    videoElement.closest('.plyr')?.classList.remove('hidden');
    this.lastSavedSecond = 0;
    this.hlsRetryCount = 0;
    this.setQualityOptions([], false, 'Chưa chọn nguồn phát');
  },

  setQualityOptions(levels, loading, label = 'Tự động') {
    const qualitySelect = document.getElementById('video-quality');
    if (!qualitySelect) return;

    qualitySelect.replaceChildren();
    if (loading) {
      qualitySelect.add(new Option('Đang tải...', '-1'));
      qualitySelect.disabled = true;
      return;
    }

    qualitySelect.add(new Option(label, '-1'));
    levels.forEach(level => {
      qualitySelect.add(new Option(`${level.height}p`, String(level.index)));
    });
    qualitySelect.value = '-1';
    qualitySelect.disabled = levels.length === 0;
  },

  togglePlay() {
    if (!this.playerInstance || this.isEmbedActive()) return;
    this.playerInstance.togglePlay();
  },

  toggleFullscreen() {
    if (!this.playerInstance || this.isEmbedActive()) return;
    this.playerInstance.fullscreen.toggle();
  },

  destroy() {
    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }
    if (this.playerInstance) {
      this.playerInstance.stop();
    }
  }
};