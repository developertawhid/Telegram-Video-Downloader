/**
 * Telegram Media Downloader Script
 * Fixes, cleaning, and preparation for production.
 * This script is designed to run as a Userscript (e.g., Tampermonkey/Greasemonkey).
 * The use of 'unsafeWindow' assumes a Userscript environment.
 */
'use strict';

(function () {
    // --- Constants ---
    const APP_NAME = '[Tel Download]';
    // Unicode values for icons (used in /k/ app)
    // https://github.com/morethanwords/tweb/blob/master/src/icons.ts
    const DOWNLOAD_ICON = "\uE95E";
    const FORWARD_ICON = "\uE97A";
    const CONTENT_RANGE_REGEX = /^bytes (\d+)-(\d+)\/(\d+)$/;
    const REFRESH_DELAY_MS = 500;
    const DEFAULT_VIDEO_MIME = 'video/mp4';
    const DEFAULT_AUDIO_MIME = 'audio/ogg';

    // --- Utility Functions ---

    /**
     * Simple logger for info and error messages.
     */
    const logger = {
        info: (message, fileName = null) => {
            const prefix = fileName ? `${fileName}: ` : '';
            console.log(`${APP_NAME} ${prefix}${message}`);
        },
        error: (message, fileName = null) => {
            const prefix = fileName ? `${fileName}: ` : '';
            console.error(`${APP_NAME} ${prefix}${message}`);
        },
    };

    /**
     * Generate a simple hash code from a string.
     * @param {string} s - The string to hash.
     * @returns {number} The unsigned 32-bit hash.
     */
    const hashCode = (s) => {
        let h = 0;
        const l = s.length;
        for (let i = 0; i < l; i++) {
            h = (((h << 5) - h) + s.charCodeAt(i)) | 0;
        }
        return h >>> 0;
    };

    /**
     * Checks if the current environment supports the File System Access API
     * and is not within an iframe (which can prevent the picker from showing).
     * Assumes a Userscript environment where 'unsafeWindow' is available.
     * @returns {boolean}
     */
    const supportsFileSystemAccess = (() => {
        // Check for 'unsafeWindow' presence for userscript environments
        if (typeof unsafeWindow !== 'undefined' && 'showSaveFilePicker' in unsafeWindow) {
            try {
                return unsafeWindow.self === unsafeWindow.top;
            } catch {
                return false;
            }
        }
        // Fallback for non-userscript environment, though showSaveFilePicker is not globally available
        return typeof window !== 'undefined' && 'showSaveFilePicker' in window;
    })();

    // --- Progress Bar DOM Management ---

    /**
     * Determines if the application is in a dark mode.
     * @returns {boolean}
     */
    const isDarkMode = () => {
        const htmlClassList = document.querySelector('html')?.classList;
        return htmlClassList?.contains('night') || htmlClassList?.contains('theme-dark');
    };

    /**
     * Creates and appends a new download progress bar to the container.
     * @param {string} videoId - Unique ID for the progress bar.
     * @param {string} fileName - Name of the file being downloaded.
     */
    const createProgressBar = (videoId, fileName) => {
        const darkMode = isDarkMode();
        const container = document.getElementById("tel-downloader-progress-bar-container");
        if (!container) {
            logger.error('Progress bar container not found.');
            return;
        }

        const innerContainer = document.createElement("div");
        innerContainer.id = `tel-downloader-progress-${videoId}`;
        Object.assign(innerContainer.style, {
            width: "20rem",
            marginTop: "0.4rem",
            padding: "0.6rem",
            backgroundColor: darkMode ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.6)",
        });

        const flexContainer = document.createElement("div");
        Object.assign(flexContainer.style, {
            display: "flex",
            justifyContent: "space-between",
        });

        const title = document.createElement("p");
        title.className = "filename";
        Object.assign(title.style, {
            margin: 0,
            color: "white",
        });
        title.innerText = fileName;

        const closeButton = document.createElement("div");
        closeButton.className = "tel-downloader-close-button";
        Object.assign(closeButton.style, {
            cursor: "pointer",
            fontSize: "1.2rem",
            color: darkMode ? "#8a8a8a" : "white",
        });
        closeButton.innerHTML = "&times;";
        closeButton.onclick = () => {
            // Use a timeout to ensure the DOM update is not interrupted immediately
            setTimeout(() => {
                container.removeChild(innerContainer);
            }, 0);
        };

        const progressBar = document.createElement("div");
        progressBar.className = "progress";
        Object.assign(progressBar.style, {
            backgroundColor: "#e2e2e2",
            position: "relative",
            width: "100%",
            height: "1.6rem",
            borderRadius: "2rem",
            overflow: "hidden",
        });

        const counter = document.createElement("p");
        counter.className = "progress-counter";
        Object.assign(counter.style, {
            position: "absolute",
            zIndex: 5,
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            margin: 0,
            color: "black", // Changed to black for better contrast on a light progress bar
        });

        const progressDiv = document.createElement("div");
        progressDiv.className = "progress-fill";
        Object.assign(progressDiv.style, {
            position: "absolute",
            height: "100%",
            width: "0%",
            backgroundColor: "#6093B5",
            transition: 'width 0.3s ease-in-out', // Added transition for smoother look
        });

        progressBar.appendChild(counter);
        progressBar.appendChild(progressDiv);
        flexContainer.appendChild(title);
        flexContainer.appendChild(closeButton);
        innerContainer.appendChild(flexContainer);
        innerContainer.appendChild(progressBar);
        container.appendChild(innerContainer);
    };

    /**
     * Updates the progress bar percentage and filename.
     * @param {string} videoId - Unique ID of the progress bar.
     * @param {string} fileName - New filename (in case it changed).
     * @param {number} progress - The percentage of download completion (0-100).
     */
    const updateProgress = (videoId, fileName, progress) => {
        const innerContainer = document.getElementById(`tel-downloader-progress-${videoId}`);
        if (!innerContainer) return;

        innerContainer.querySelector("p.filename").innerText = fileName;
        const progressBar = innerContainer.querySelector("div.progress");
        progressBar.querySelector("p.progress-counter").innerText = `${progress}%`;
        progressBar.querySelector("div.progress-fill").style.width = `${progress}%`;
    };

    /**
     * Marks the progress bar as complete.
     * @param {string} videoId - Unique ID of the progress bar.
     */
    const completeProgress = (videoId) => {
        const innerContainer = document.getElementById(`tel-downloader-progress-${videoId}`);
        if (!innerContainer) return;

        const progressBar = innerContainer.querySelector("div.progress");
        progressBar.querySelector("p.progress-counter").innerText = "Completed";
        const progressFill = progressBar.querySelector("div.progress-fill");
        progressFill.style.backgroundColor = "#B6C649"; // Green
        progressFill.style.width = "100%";
    };

    /**
     * Marks the progress bar as aborted/failed.
     * @param {string} videoId - Unique ID of the progress bar.
     */
    const abortProgress = (videoId) => {
        const innerContainer = document.getElementById(`tel-downloader-progress-${videoId}`);
        if (!innerContainer) return;

        const progressBar = innerContainer.querySelector("div.progress");
        progressBar.querySelector("p.progress-counter").innerText = "Aborted";
        const progressFill = progressBar.querySelector("div.progress-fill");
        progressFill.style.backgroundColor = "#D16666"; // Red
        progressFill.style.width = "100%";
    };

    // --- Core Download Logic ---

    /**
     * Initiates a multi-part video download.
     * @param {string} url - The video URL.
     */
    const tel_download_video = (url) => {
        let blobs = [];
        let nextOffset = 0;
        let totalSize = null;
        let fileExtension = "mp4"; // Default extension

        // Generate unique ID for the download
        const videoId = `${(Math.random() + 1).toString(36).substring(2, 10)}_${Date.now()}`;
        
        let fileName = `${hashCode(url).toString(36)}.${fileExtension}`;

        // Attempt to extract metadata from the URL
        try {
            const urlParts = url.split("/");
            const lastPart = urlParts[urlParts.length - 1];
            const metadata = JSON.parse(decodeURIComponent(lastPart));
            if (metadata.fileName) {
                fileName = metadata.fileName;
                const parts = fileName.split('.');
                if (parts.length > 1) {
                    fileExtension = parts.pop();
                }
            }
        } catch (e) {
            // Ignore error, use default filename
        }

        logger.info(`Starting download for URL: ${url}`, fileName);

        /**
         * Recursive function to fetch the next part of the file.
         * @param {FileSystemWritableFileStream | null} writable - The writable stream for File System Access API.
         */
        const fetchNextPart = (writable) => {
            const headers = {
                'Range': `bytes=${nextOffset}-`,
                // Including a User-Agent is sometimes necessary to bypass server checks
                'User-Agent': "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            };

            fetch(url, { method: "GET", headers })
                .then(res => {
                    if (![200, 206].includes(res.status)) {
                        throw new Error(`Non 200/206 response was received: ${res.status}`);
                    }

                    const contentType = res.headers.get("Content-Type")?.split(";")[0];
                    if (!contentType || !contentType.startsWith("video/")) {
                        throw new Error(`Received non-video MIME type: ${contentType}`);
                    }
                    
                    // Update file extension based on response
                    fileExtension = contentType.split("/")[1] || fileExtension;
                    if (!fileName.endsWith(`.${fileExtension}`)) {
                        fileName = `${fileName.substring(0, fileName.lastIndexOf('.') + 1)}${fileExtension}`;
                    }
                    
                    const contentRange = res.headers.get("Content-Range");
                    const match = contentRange?.match(CONTENT_RANGE_REGEX);
                    
                    if (!match) {
                         // This is likely a full 200 response, not partial content (206)
                        if (res.status === 200 && nextOffset === 0) {
                            totalSize = Number(res.headers.get("Content-Length"));
                            logger.info(`Received full 200 response. Total size: ${totalSize} bytes.`, fileName);
                            // Set nextOffset to totalSize to indicate completion after this chunk
                            nextOffset = totalSize;
                            return res.blob();
                        }
                        throw new Error("Missing or invalid Content-Range header for partial content.");
                    }

                    const [/* fullMatch */, startOffsetStr, endOffsetStr, totalSizeStr] = match;
                    const startOffset = parseInt(startOffsetStr);
                    const endOffset = parseInt(endOffsetStr);
                    const newTotalSize = parseInt(totalSizeStr);

                    if (startOffset !== nextOffset) {
                        logger.error(`Gap detected. Expected offset: ${nextOffset}, got: ${startOffset}`, fileName);
                        throw new Error("Gap detected between responses.");
                    }
                    if (totalSize && newTotalSize !== totalSize) {
                        logger.error(`Total size differs. Initial: ${totalSize}, current: ${newTotalSize}`, fileName);
                        throw new Error("Total size differs.");
                    }

                    nextOffset = endOffset + 1;
                    totalSize = newTotalSize;

                    const contentLength = res.headers.get("Content-Length");
                    const progress = totalSize ? ((nextOffset * 100) / totalSize).toFixed(0) : 0;

                    logger.info(`Received ${contentLength} bytes from ${contentRange}. Progress: ${progress}%`, fileName);
                    updateProgress(videoId, fileName, progress);

                    return res.blob();
                })
                .then(resBlob => {
                    if (!resBlob) return; // Skip if response was non-blob

                    if (writable) {
                        return writable.write(resBlob).catch(err => {
                            logger.error(`Failed to write to writable stream: ${err.message}`, fileName);
                            throw err;
                        });
                    } else {
                        blobs.push(resBlob);
                    }
                })
                .then(() => {
                    if (!totalSize) {
                        throw new Error("Total size is NULL, unable to determine end of file.");
                    }

                    if (nextOffset < totalSize) {
                        fetchNextPart(writable); // Continue fetching
                    } else {
                        if (writable) {
                            writable.close()
                                .then(() => logger.info("Download finished and stream closed.", fileName))
                                .catch(err => logger.error(`Error closing writable stream: ${err.message}`, fileName));
                        } else {
                            saveBlob(blobs, fileName, DEFAULT_VIDEO_MIME); // Save concatenated blob
                        }
                        completeProgress(videoId);
                    }
                })
                .catch(reason => {
                    logger.error(reason, fileName);
                    abortProgress(videoId);
                });
        };

        /**
         * Saves the concatenated blobs to the user's computer.
         * @param {Blob[]} blobArray - Array of blobs to concatenate.
         * @param {string} name - The filename.
         * @param {string} mimeType - The MIME type for the resulting Blob.
         */
        const saveBlob = (blobArray, name, mimeType) => {
            logger.info("Concatenating blobs and triggering download...", name);

            const blob = new Blob(blobArray, { type: mimeType });
            const blobUrl = window.URL.createObjectURL(blob);

            logger.info(`Final blob size: ${blob.size} bytes`, name);

            const a = document.createElement("a");
            document.body.appendChild(a);
            a.href = blobUrl;
            a.download = name;
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(blobUrl);

            logger.info("Download triggered", name);
        };

        // Initialize progress bar
        createProgressBar(videoId, fileName);

        // Start download process
        if (supportsFileSystemAccess) {
            // Use File System Access API
            (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).showSaveFilePicker({ suggestedName: fileName })
                .then(handle => handle.createWritable())
                .then(writable => fetchNextPart(writable))
                .catch(err => {
                    if (err.name !== "AbortError") {
                        logger.error(`File System Access API error: ${err.name} - ${err.message}`, fileName);
                        // Fallback to in-memory download if writeable failed after picker was shown
                        fetchNextPart(null);
                    } else {
                        // User cancelled the save dialog
                        abortProgress(videoId);
                    }
                });
        } else {
            // Fallback: In-memory blob concatenation
            fetchNextPart(null);
        }
    };

    /**
     * Initiates an audio download (simpler since it's typically one chunk or a smaller file).
     * Reuses video logic structure but skips the progress bar and File System Access API complexity
     * for simplicity, as audio files are usually small.
     * @param {string} url - The audio URL.
     */
    const tel_download_audio = (url) => {
        let blobs = [];
        let nextOffset = 0;
        let totalSize = null;
        // Use a simple hash-based filename for audio as metadata extraction is less common
        const fileName = `${hashCode(url).toString(36)}.ogg`;

        /**
         * Recursive function to fetch the next part of the file.
         * @param {FileSystemWritableFileStream | null} writable - The writable stream. (Kept for optional future expansion)
         */
        const fetchNextPart = (writable) => {
            const headers = {
                'Range': `bytes=${nextOffset}-`,
            };

            fetch(url, { method: "GET", headers })
                .then(res => {
                    if (![200, 206].includes(res.status)) {
                        throw new Error(`Non 200/206 response was received: ${res.status}`);
                    }

                    const contentType = res.headers.get("Content-Type")?.split(";")[0];
                    if (!contentType || !contentType.startsWith("audio/")) {
                        throw new Error(`Received non-audio MIME type: ${contentType}`);
                    }

                    const contentRange = res.headers.get("Content-Range");
                    const match = contentRange?.match(CONTENT_RANGE_REGEX);

                    if (match) {
                        const [/* fullMatch */, startOffsetStr, endOffsetStr, totalSizeStr] = match;
                        const startOffset = parseInt(startOffsetStr);
                        const endOffset = parseInt(endOffsetStr);
                        const newTotalSize = parseInt(totalSizeStr);

                        if (startOffset !== nextOffset) {
                            logger.error(`Gap detected. Expected offset: ${nextOffset}, got: ${startOffset}`, fileName);
                            throw new Error("Gap detected between responses.");
                        }
                        if (totalSize && newTotalSize !== totalSize) {
                            logger.error(`Total size differs. Initial: ${totalSize}, current: ${newTotalSize}`, fileName);
                            throw new Error("Total size differs.");
                        }

                        nextOffset = endOffset + 1;
                        totalSize = newTotalSize;
                    } else if (res.status === 200 && nextOffset === 0) {
                        // Full 200 response
                        totalSize = Number(res.headers.get("Content-Length"));
                        nextOffset = totalSize;
                    } else {
                         throw new Error("Missing or invalid Content-Range header for partial content.");
                    }

                    logger.info(`Get response: ${res.headers.get("Content-Length")} bytes from ${contentRange || 'full content'}`, fileName);
                    return res.blob();
                })
                .then(resBlob => {
                    if (!resBlob) return;

                    if (writable) {
                        // For audio, we default to in-memory, but this path is kept clean
                        return writable.write(resBlob);
                    } else {
                        blobs.push(resBlob);
                    }
                })
                .then(() => {
                    if (nextOffset < totalSize) {
                        fetchNextPart(writable);
                    } else {
                        if (writable) {
                            writable.close()
                                .then(() => logger.info("Audio download finished and stream closed.", fileName));
                        } else {
                            saveBlob(blobs, fileName, DEFAULT_AUDIO_MIME);
                        }
                    }
                })
                .catch(reason => {
                    logger.error(reason, fileName);
                    // No progress bar to abort for audio
                });
        };

        /**
         * Saves the concatenated blobs to the user's computer.
         * @param {Blob[]} blobArray - Array of blobs to concatenate.
         * @param {string} name - The filename.
         * @param {string} mimeType - The MIME type for the resulting Blob.
         */
        const saveBlob = (blobArray, name, mimeType) => {
            logger.info("Concatenating blobs and triggering download...", name);

            const blob = new Blob(blobArray, { type: mimeType });
            const blobUrl = window.URL.createObjectURL(blob);

            logger.info(`Final blob size: ${blob.size} bytes`, name);

            const a = document.createElement("a");
            document.body.appendChild(a);
            a.href = blobUrl;
            a.download = name;
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(blobUrl);

            logger.info("Download triggered", name);
        };

        // Start download process (forcing in-memory for audio to simplify)
        fetchNextPart(null);
    };

    /**
     * Simple download for images.
     * @param {string} imageUrl - The image URL.
     */
    const tel_download_image = (imageUrl) => {
        // Simple download is used for images as they are generally single-chunk and small
        const fileName = `${(Math.random() + 1).toString(36).substring(2, 10)}.jpeg`; // Assuming jpeg/jpg is common, though a proper check would be better

        const a = document.createElement("a");
        document.body.appendChild(a);
        a.href = imageUrl;
        a.download = fileName;
        a.click();
        document.body.removeChild(a);

        logger.info("Download triggered", fileName);
    };

    // --- DOM Observer Loops (Intervals) ---

    // For webz /a/ webapp
    setInterval(() => {
        // --- Stories (webz /a/) ---
        const storiesContainer = document.getElementById("StoryViewer");
        if (storiesContainer) {
            const createDownloadButton = () => {
                const downloadIcon = document.createElement("i");
                downloadIcon.className = "icon icon-download";
                const downloadButton = document.createElement("button");
                downloadButton.className =
                    "Button TkphaPyQ tiny translucent-white round tel-download";
                downloadButton.appendChild(downloadIcon);
                downloadButton.setAttribute("type", "button");
                downloadButton.setAttribute("title", "Download");
                downloadButton.setAttribute("aria-label", "Download");
                downloadButton.onclick = () => {
                    // 1. Story with video
                    const video = storiesContainer.querySelector("video");
                    const videoSrc =
                        video?.src ||
                        video?.currentSrc ||
                        video?.querySelector("source")?.src;
                    if (videoSrc) {
                        tel_download_video(videoSrc);
                    } else {
                        // 2. Story with image
                        // Select the last image as it's typically the active one
                        const images = storiesContainer.querySelectorAll("img.PVZ8TOWS");
                        const imageSrc = images.length > 0 ? images[images.length - 1]?.src : null;
                        if (imageSrc) tel_download_image(imageSrc);
                    }
                };
                return downloadButton;
            };

            const storyHeader =
                storiesContainer.querySelector(".GrsJNw3y") ||
                storiesContainer.querySelector(".DropdownMenu")?.parentNode;
            if (storyHeader && !storyHeader.querySelector(".tel-download")) {
                const existingButton = storyHeader.querySelector("button");
                if (existingButton) {
                    storyHeader.insertBefore(createDownloadButton(), existingButton);
                } else {
                    storyHeader.appendChild(createDownloadButton()); // Fallback
                }
            }
        }

        // --- Media Viewer (webz /a/) ---
        const mediaContainer = document.querySelector(
            "#MediaViewer .MediaViewerSlide--active"
        );
        const mediaViewerActions = document.querySelector(
            "#MediaViewer .MediaViewerActions"
        );
        if (!mediaContainer || !mediaViewerActions) return;

        const videoPlayer = mediaContainer.querySelector(
            ".MediaViewerContent > .VideoPlayer"
        );
        const img = mediaContainer.querySelector(".MediaViewerContent > div > img");

        // Prepare a generic download button template for the topbar
        const createTopDownloadButton = () => {
            const downloadIcon = document.createElement("i");
            downloadIcon.className = "icon icon-download";
            const downloadButton = document.createElement("button");
            downloadButton.className =
                "Button smaller translucent-white round tel-download";
            downloadButton.setAttribute("type", "button");
            downloadButton.setAttribute("title", "Download");
            downloadButton.setAttribute("aria-label", "Download");
            downloadButton.appendChild(downloadIcon);
            return downloadButton;
        };

        const existingDownloadButton = mediaViewerActions.querySelector("button.tel-download");
        const hasNativeDownload = mediaViewerActions.querySelector('button[title="Download"]');

        let mediaUrl = null;
        let isVideo = false;

        if (videoPlayer) {
            mediaUrl = videoPlayer.querySelector("video")?.currentSrc;
            isVideo = true;
        } else if (img && img.src) {
            mediaUrl = img.src;
            isVideo = false;
        }

        if (!mediaUrl) {
            // Remove our custom button if the active media doesn't have a URL (e.g., placeholder)
            if (existingDownloadButton) {
                existingDownloadButton.remove();
            }
            return;
        }

        // --- Handle Topbar Download Button ---
        let topDownloadButton = existingDownloadButton || createTopDownloadButton();
        const currentUrl = topDownloadButton.getAttribute("data-tel-download-url");

        if (currentUrl !== mediaUrl) {
            // Update the button for the new media
            topDownloadButton.setAttribute("data-tel-download-url", mediaUrl);
            topDownloadButton.onclick = () => {
                if (isVideo) {
                    tel_download_video(mediaUrl);
                } else {
                    tel_download_image(mediaUrl);
                }
            };
        }

        if (mediaUrl && !hasNativeDownload && !existingDownloadButton) {
            // Add the button if it doesn't exist and there's no native one
            mediaViewerActions.prepend(topDownloadButton);
        } else if (mediaUrl && hasNativeDownload && existingDownloadButton) {
            // Remove our custom button if native download exists (to avoid duplicates)
            existingDownloadButton.remove();
        }

        // --- Handle Video Player Controls Download Button (webz /a/) ---
        if (videoPlayer) {
            const controls = videoPlayer.querySelector(".VideoPlayerControls");
            if (controls) {
                const buttons = controls.querySelector(".buttons");
                if (buttons && !buttons.querySelector("button.tel-download")) {
                    const downloadButtonControl = createTopDownloadButton();
                    downloadButtonControl.className = downloadButtonControl.className.replace('smaller ', ''); // Make it standard size if needed
                    downloadButtonControl.onclick = topDownloadButton.onclick; // Use the same handler
                    downloadButtonControl.setAttribute("data-tel-download-url", mediaUrl);

                    const spacer = buttons.querySelector(".spacer");
                    if (spacer) {
                        spacer.after(downloadButtonControl);
                    } else {
                        buttons.appendChild(downloadButtonControl);
                    }
                }
            }
        }
    }, REFRESH_DELAY_MS);

    // For webk /k/ webapp
    setInterval(() => {
        // --- Voice Message or Circle Video (webk /k/) ---
        const pinnedAudio = document.body.querySelector(".pinned-audio");
        const audioElements = document.body.querySelectorAll("audio-element");

        if (pinnedAudio) {
            const dataMid = pinnedAudio.getAttribute("data-mid");
            let downloadButtonPinnedAudio = document.body.querySelector("._tel_download_button_pinned_container");

            // Find the corresponding audio element in the chat
            const currentAudioElement = Array.from(audioElements).find(
                (el) => el.getAttribute("data-mid") === dataMid
            );

            if (currentAudioElement && dataMid) {
                const link = currentAudioElement.audio?.getAttribute("src");
                const isAudio = currentAudioElement.audio instanceof HTMLAudioElement;

                if (link) {
                    if (!downloadButtonPinnedAudio) {
                        downloadButtonPinnedAudio = document.createElement("button");
                        downloadButtonPinnedAudio.className =
                            "btn-icon tgico-download _tel_download_button_pinned_container";
                        downloadButtonPinnedAudio.innerHTML = `<span class="tgico button-icon">${DOWNLOAD_ICON}</span>`;
                        downloadButtonPinnedAudio.setAttribute("type", "button");
                        downloadButtonPinnedAudio.setAttribute("title", "Download");
                        downloadButtonPinnedAudio.setAttribute("aria-label", "Download");
                        
                        const utilsContainer = pinnedAudio.querySelector(".pinned-container-wrapper-utils");
                        if (utilsContainer) {
                            utilsContainer.appendChild(downloadButtonPinnedAudio);
                        }
                    }

                    if (downloadButtonPinnedAudio.getAttribute("data-mid") !== dataMid) {
                        downloadButtonPinnedAudio.onclick = (e) => {
                            e.stopPropagation();
                            if (isAudio) {
                                tel_download_audio(link);
                            } else {
                                // Assume circular video if not pure audio
                                tel_download_video(link); 
                            }
                        };
                        downloadButtonPinnedAudio.setAttribute("data-mid", dataMid);
                    }
                }
            } else if (downloadButtonPinnedAudio) {
                 // Remove button if pinned audio is gone
                 downloadButtonPinnedAudio.remove();
            }
        }

        // --- Stories (webk /k/) ---
        const storiesContainer = document.getElementById("stories-viewer");
        if (storiesContainer) {
            const createDownloadButton = () => {
                const downloadButton = document.createElement("button");
                downloadButton.className = "btn-icon rp tel-download";
                downloadButton.innerHTML = `<span class="tgico">${DOWNLOAD_ICON}</span><div class="c-ripple"></div>`;
                downloadButton.setAttribute("type", "button");
                downloadButton.setAttribute("title", "Download");
                downloadButton.setAttribute("aria-label", "Download");
                downloadButton.onclick = () => {
                    // 1. Story with video
                    const video = storiesContainer.querySelector("video.media-video");
                    const videoSrc =
                        video?.src ||
                        video?.currentSrc ||
                        video?.querySelector("source")?.src;
                    if (videoSrc) {
                        tel_download_video(videoSrc);
                    } else {
                        // 2. Story with image
                        const imageSrc = storiesContainer.querySelector("img.media-photo")?.src;
                        if (imageSrc) tel_download_image(imageSrc);
                    }
                };
                return downloadButton;
            };

            const storyHeader = storiesContainer.querySelector("[class^='_ViewerStoryHeaderRight']");
            if (storyHeader && !storyHeader.querySelector(".tel-download")) {
                storyHeader.prepend(createDownloadButton());
            }

            const storyFooter = storiesContainer.querySelector("[class^='_ViewerStoryFooterRight']");
            if (storyFooter && !storyFooter.querySelector(".tel-download")) {
                storyFooter.prepend(createDownloadButton());
            }
        }

        // --- Media Viewer (webk /k/) ---
        const mediaContainer = document.querySelector(".media-viewer-whole");
        if (!mediaContainer) return;
        
        const mediaAspecter = mediaContainer.querySelector(
            ".media-viewer-movers .media-viewer-aspecter"
        );
        const mediaButtons = mediaContainer.querySelector(
            ".media-viewer-topbar .media-viewer-buttons"
        );
        if (!mediaAspecter || !mediaButtons) return;

        // Query hidden buttons and unhide them
        let onDownload = null;
        const hiddenButtons = mediaButtons.querySelectorAll("button.btn-icon.hide");
        for (const btn of hiddenButtons) {
            btn.classList.remove("hide");
            if (btn.textContent === FORWARD_ICON) {
                btn.classList.add("tgico-forward");
            }
            if (btn.textContent === DOWNLOAD_ICON) {
                btn.classList.add("tgico-download");
                // Use official download buttons' click event
                onDownload = () => btn.click();
                logger.info("Found native download button.", 'Media Viewer');
            }
        }
        
        const hasNativeDownload = mediaButtons.querySelector("button.btn-icon.tgico-download");
        const hasCustomDownload = mediaButtons.querySelector("button.tel-download");

        const videoInPlayer = mediaAspecter.querySelector(".ckin__player video");
        const videoElement = mediaAspecter.querySelector("video"); // Could be an unloaded GIF or video
        const imageThumbnail = mediaAspecter.querySelector("img.thumbnail");

        let mediaType = null;
        let mediaSource = null;

        if (videoInPlayer) {
            // 1. Video player detected
            mediaType = 'video';
            mediaSource = videoInPlayer.src;

            // Add download button to video controls (for /k/ app video player)
            const controls = mediaAspecter.querySelector(".default__controls.ckin__controls");
            if (controls && !controls.querySelector(".tel-download")) {
                const brControls = controls.querySelector(".bottom-controls .right-controls");
                if (brControls) {
                    const downloadButton = document.createElement("button");
                    downloadButton.className = "btn-icon default__button tgico-download tel-download";
                    downloadButton.innerHTML = `<span class="tgico">${DOWNLOAD_ICON}</span>`;
                    downloadButton.setAttribute("type", "button");
                    downloadButton.setAttribute("title", "Download");
                    downloadButton.setAttribute("aria-label", "Download");
                    downloadButton.onclick = onDownload || (() => tel_download_video(mediaSource));
                    brControls.prepend(downloadButton);
                }
            }
        } else if (videoElement) {
            // 2. Video/GIF HTML element detected (not in the full player)
            mediaType = 'video';
            mediaSource = videoElement.src;
        } else if (imageThumbnail && imageThumbnail.src) {
            // 3. Image detected
            mediaType = 'image';
            mediaSource = imageThumbnail.src;
        }
        
        // --- Add/Update Topbar Download Button (for elements without native buttons) ---
        if (mediaSource && !hasNativeDownload) {
            let downloadButton = hasCustomDownload;

            if (!downloadButton) {
                downloadButton = document.createElement("button");
                downloadButton.className = "btn-icon tgico-download tel-download";
                downloadButton.innerHTML = `<span class="tgico button-icon">${DOWNLOAD_ICON}</span>`;
                downloadButton.setAttribute("type", "button");
                downloadButton.setAttribute("title", "Download");
                downloadButton.setAttribute("aria-label", "Download");
                mediaButtons.prepend(downloadButton);
            }
            
            // Always update the handler in case the media changed
            downloadButton.onclick = onDownload || (() => {
                if (mediaType === 'video') {
                    tel_download_video(mediaSource);
                } else if (mediaType === 'image') {
                    tel_download_image(mediaSource);
                }
            });
        } else if (!mediaSource && hasCustomDownload) {
             // Remove custom button if the active media is no longer present
             hasCustomDownload.remove();
        }


    }, REFRESH_DELAY_MS);

    // --- Progress Bar Container Setup (Self-Executing Function) ---
    (function setupProgressBar() {
        if (document.getElementById("tel-downloader-progress-bar-container")) return; // Already setup

        const body = document.querySelector("body");
        const container = document.createElement("div");
        container.id = "tel-downloader-progress-bar-container";
        Object.assign(container.style, {
            position: "fixed",
            bottom: "0",
            right: "0",
            // Higher zIndex for /a/ and lower for /k/ to fit app context
            zIndex: location.pathname.startsWith("/k/") ? "4" : "1600",
            padding: "10px", // Added padding for better visual spacing
            display: "flex",
            flexDirection: "column-reverse", // New downloads appear at the bottom
        });
        body.appendChild(container);
        logger.info("Progress bar container setup.");
    })();

    logger.info("Completed script setup.");
})();