/**
 * Pendo Track Events for Mintlify Documentation Site
 *
 * Instruments custom Track Events by listening to DOM interactions
 * on Mintlify's built-in components (API playground, search, copy buttons,
 * accordions, and feedback widgets).
 */
(function () {
  "use strict";

  function waitForPendo(callback, maxAttempts) {
    var attempts = 0;
    var limit = maxAttempts || 50;
    var interval = setInterval(function () {
      attempts++;
      if (typeof pendo !== "undefined" && typeof pendo.track === "function") {
        clearInterval(interval);
        callback();
      } else if (attempts >= limit) {
        clearInterval(interval);
      }
    }, 200);
  }

  function getPageInfo() {
    return {
      pagePath: window.location.pathname,
      pageTitle: document.title
    };
  }

  // ---------------------------------------------------------------
  // Event 1: api_playground_request_executed
  // Fires when a user executes an API request from the playground.
  // Intercepts fetch/XMLHttpRequest calls targeting the sandbox API.
  // ---------------------------------------------------------------
  function instrumentApiPlaygroundRequests() {
    var apiBaseUrl = "sandbox.mintlify.com";

    // Intercept fetch requests to the API playground
    var originalFetch = window.fetch;
    window.fetch = function () {
      var url = arguments[0];
      var options = arguments[1] || {};
      var urlString = typeof url === "string" ? url : url instanceof Request ? url.url : String(url);

      if (urlString.indexOf(apiBaseUrl) !== -1) {
        var startTime = Date.now();
        var httpMethod = (options.method || "GET").toUpperCase();
        var endpoint = "";
        try {
          var parsedUrl = new URL(urlString);
          endpoint = parsedUrl.pathname;
        } catch (e) {
          endpoint = urlString;
        }
        var hasAuthToken = !!(options.headers && (options.headers.Authorization || options.headers.authorization));

        return originalFetch.apply(this, arguments).then(function (response) {
          var responseTime = Date.now() - startTime;
          try {
            pendo.track("api_playground_request_executed", {
              endpoint: endpoint,
              httpMethod: httpMethod,
              responseStatusCode: response.status,
              responseTime: responseTime,
              hasAuthToken: hasAuthToken
            });

            // Event 2: api_plant_created (POST /plants)
            if (httpMethod === "POST" && /\/plants\/?$/.test(endpoint)) {
              var isSuccessful = response.status >= 200 && response.status < 300;
              try {
                var body = options.body ? JSON.parse(options.body) : {};
                pendo.track("api_plant_created", {
                  plantName: body.name || "",
                  plantTag: body.tag || "",
                  responseStatusCode: response.status,
                  responseTime: responseTime,
                  isSuccessful: isSuccessful
                });
              } catch (e) {
                pendo.track("api_plant_created", {
                  responseStatusCode: response.status,
                  responseTime: responseTime,
                  isSuccessful: isSuccessful
                });
              }
            }

            // Event 3: api_plant_deleted (DELETE /plants/{id})
            if (httpMethod === "DELETE" && /\/plants\/\w+/.test(endpoint)) {
              var plantId = endpoint.split("/").pop();
              pendo.track("api_plant_deleted", {
                plantId: plantId,
                responseStatusCode: response.status,
                isSuccessful: response.status >= 200 && response.status < 300
              });
            }
          } catch (e) {
            // Do not let tracking break the application
          }
          return response;
        });
      }

      return originalFetch.apply(this, arguments);
    };

    // Intercept XMLHttpRequest for broader compatibility
    var originalXhrOpen = XMLHttpRequest.prototype.open;
    var originalXhrSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url) {
      this._pendoMethod = method;
      this._pendoUrl = url;
      return originalXhrOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function (body) {
      var xhr = this;
      var urlString = String(xhr._pendoUrl || "");

      if (urlString.indexOf(apiBaseUrl) !== -1) {
        var startTime = Date.now();
        var httpMethod = (xhr._pendoMethod || "GET").toUpperCase();
        var endpoint = "";
        try {
          var parsedUrl = new URL(urlString);
          endpoint = parsedUrl.pathname;
        } catch (e) {
          endpoint = urlString;
        }

        xhr.addEventListener("load", function () {
          var responseTime = Date.now() - startTime;
          try {
            pendo.track("api_playground_request_executed", {
              endpoint: endpoint,
              httpMethod: httpMethod,
              responseStatusCode: xhr.status,
              responseTime: responseTime,
              hasAuthToken: false
            });

            if (httpMethod === "POST" && /\/plants\/?$/.test(endpoint)) {
              var isSuccessful = xhr.status >= 200 && xhr.status < 300;
              try {
                var parsedBody = body ? JSON.parse(body) : {};
                pendo.track("api_plant_created", {
                  plantName: parsedBody.name || "",
                  plantTag: parsedBody.tag || "",
                  responseStatusCode: xhr.status,
                  responseTime: responseTime,
                  isSuccessful: isSuccessful
                });
              } catch (e) {
                pendo.track("api_plant_created", {
                  responseStatusCode: xhr.status,
                  responseTime: responseTime,
                  isSuccessful: isSuccessful
                });
              }
            }

            if (httpMethod === "DELETE" && /\/plants\/\w+/.test(endpoint)) {
              var plantId = endpoint.split("/").pop();
              pendo.track("api_plant_deleted", {
                plantId: plantId,
                responseStatusCode: xhr.status,
                isSuccessful: xhr.status >= 200 && xhr.status < 300
              });
            }
          } catch (e) {
            // Do not let tracking break the application
          }
        });
      }

      return originalXhrSend.apply(this, arguments);
    };
  }

  // ---------------------------------------------------------------
  // Event 4: documentation_search_executed
  // Fires when a user executes a search query in the docs search.
  // ---------------------------------------------------------------
  function instrumentDocumentationSearch() {
    var debounceTimer = null;

    document.addEventListener("keydown", function (e) {
      // Mintlify search is typically triggered by Cmd+K or Ctrl+K
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        // Wait for the search modal to appear, then listen for input
        setTimeout(function () {
          var searchInput = document.querySelector(
            '[role="combobox"], [type="search"], input[placeholder*="Search"], input[placeholder*="search"]'
          );
          if (searchInput && !searchInput._pendoTracked) {
            searchInput._pendoTracked = true;
            searchInput.addEventListener("input", function () {
              var query = searchInput.value;
              if (debounceTimer) clearTimeout(debounceTimer);
              debounceTimer = setTimeout(function () {
                if (query && query.length >= 2) {
                  var results = document.querySelectorAll(
                    '[role="option"], [role="listbox"] > *, [class*="result"], [class*="search-item"]'
                  );
                  try {
                    pendo.track("documentation_search_executed", {
                      searchQuery: query.substring(0, 100),
                      resultsCount: results.length,
                      searchSource: "keyboard_shortcut"
                    });
                  } catch (e) {
                    // Do not let tracking break the application
                  }
                }
              }, 800);
            });

            // Track result selection
            document.addEventListener("click", function onSearchResultClick(e) {
              var option = e.target.closest('[role="option"], [class*="result"], [class*="search-item"]');
              if (option) {
                var allOptions = document.querySelectorAll(
                  '[role="option"], [class*="result"], [class*="search-item"]'
                );
                var selectedIndex = Array.prototype.indexOf.call(allOptions, option);
                try {
                  pendo.track("documentation_search_executed", {
                    searchQuery: (searchInput.value || "").substring(0, 100),
                    resultsCount: allOptions.length,
                    searchSource: "result_click",
                    selectedResultIndex: selectedIndex,
                    selectedResultPage: option.textContent ? option.textContent.substring(0, 100) : ""
                  });
                } catch (e) {
                  // Do not let tracking break the application
                }
              }
            });
          }
        }, 300);
      }
    });
  }

  // ---------------------------------------------------------------
  // Event 5: code_snippet_copied
  // Fires when a user copies a code snippet using the copy button.
  // ---------------------------------------------------------------
  function instrumentCodeSnippetCopy() {
    document.addEventListener("click", function (e) {
      // Mintlify copy buttons are typically inside code blocks
      var copyButton = e.target.closest(
        'button[aria-label*="Copy"], button[aria-label*="copy"], [class*="copy"], button[title*="Copy"]'
      );
      if (copyButton) {
        var codeBlock = copyButton.closest("pre, [class*='code-block'], [class*='codeblock'], .code-group");
        if (codeBlock) {
          var codeElement = codeBlock.querySelector("code");
          var codeContent = codeElement ? codeElement.textContent : "";
          var codeLanguage = "";
          if (codeElement && codeElement.className) {
            var langMatch = codeElement.className.match(/language-(\w+)/);
            if (langMatch) codeLanguage = langMatch[1];
          }

          // Detect active tab in code group
          var codeGroup = copyButton.closest(".code-group, [class*='code-group']");
          var codeGroupTab = "";
          if (codeGroup) {
            var activeTab = codeGroup.querySelector(
              '[aria-selected="true"], [data-state="active"], .active'
            );
            if (activeTab) codeGroupTab = activeTab.textContent || "";
          }

          var info = getPageInfo();
          try {
            pendo.track("code_snippet_copied", {
              codeLanguage: codeLanguage || "unknown",
              snippetLength: codeContent.length,
              pageTitle: info.pageTitle,
              pagePath: info.pagePath,
              codeGroupTab: codeGroupTab
            });
          } catch (e) {
            // Do not let tracking break the application
          }
        }
      }
    });
  }

  // ---------------------------------------------------------------
  // Event 6: quickstart_step_completed
  // Fires when a user opens an accordion step in the quickstart.
  // ---------------------------------------------------------------
  function instrumentQuickstartSteps() {
    var quickstartSteps = [
      "Clone your docs locally",
      "Preview changes",
      "Install our Github app",
      "Push your changes"
    ];
    var totalSteps = quickstartSteps.length;

    document.addEventListener("click", function (e) {
      // Only track on the quickstart page
      if (window.location.pathname.indexOf("quickstart") === -1) return;

      var accordionTrigger = e.target.closest(
        '[data-state], [class*="accordion"] button, [class*="Accordion"] button, details summary'
      );
      if (!accordionTrigger) return;

      var accordionTitle = accordionTrigger.textContent.trim();
      var stepIndex = -1;
      var stepName = "";

      for (var i = 0; i < quickstartSteps.length; i++) {
        if (accordionTitle.indexOf(quickstartSteps[i]) !== -1) {
          stepIndex = i;
          stepName = quickstartSteps[i];
          break;
        }
      }

      if (stepIndex === -1) return;

      try {
        pendo.track("quickstart_step_completed", {
          stepName: stepName,
          stepIndex: stepIndex + 1,
          totalSteps: totalSteps,
          isLastStep: stepIndex === totalSteps - 1
        });
      } catch (e) {
        // Do not let tracking break the application
      }
    });
  }

  // ---------------------------------------------------------------
  // Event 7: documentation_feedback_submitted
  // Fires when a user submits feedback on a documentation page.
  // ---------------------------------------------------------------
  function instrumentDocumentationFeedback() {
    document.addEventListener("click", function (e) {
      var feedbackButton = e.target.closest(
        '[class*="feedback"] button, [class*="Feedback"] button, [aria-label*="helpful"], [aria-label*="Helpful"], button[class*="thumbs"]'
      );
      if (!feedbackButton) return;

      var feedbackSentiment = "unknown";
      var buttonText = (feedbackButton.textContent || "").toLowerCase();
      var ariaLabel = (feedbackButton.getAttribute("aria-label") || "").toLowerCase();
      var combined = buttonText + " " + ariaLabel;

      if (combined.indexOf("yes") !== -1 || combined.indexOf("helpful") !== -1 || combined.indexOf("up") !== -1) {
        feedbackSentiment = "positive";
      } else if (combined.indexOf("no") !== -1 || combined.indexOf("not") !== -1 || combined.indexOf("down") !== -1) {
        feedbackSentiment = "negative";
      }

      var info = getPageInfo();
      try {
        pendo.track("documentation_feedback_submitted", {
          pagePath: info.pagePath,
          pageTitle: info.pageTitle,
          feedbackType: "page_rating",
          feedbackSentiment: feedbackSentiment,
          hasComment: false
        });
      } catch (e) {
        // Do not let tracking break the application
      }
    });

    // Track feedback form submissions (if a comment form appears after clicking)
    document.addEventListener("submit", function (e) {
      var feedbackForm = e.target.closest(
        '[class*="feedback"] form, [class*="Feedback"] form'
      );
      if (!feedbackForm) return;

      var textarea = feedbackForm.querySelector("textarea");
      var comment = textarea ? textarea.value : "";
      var info = getPageInfo();

      try {
        pendo.track("documentation_feedback_submitted", {
          pagePath: info.pagePath,
          pageTitle: info.pageTitle,
          feedbackType: "comment",
          feedbackSentiment: "neutral",
          hasComment: comment.length > 0,
          commentLength: comment.length
        });
      } catch (e) {
        // Do not let tracking break the application
      }
    });
  }

  // ---------------------------------------------------------------
  // Initialize all tracking
  // ---------------------------------------------------------------
  waitForPendo(function () {
    instrumentApiPlaygroundRequests();
    instrumentDocumentationSearch();
    instrumentCodeSnippetCopy();
    instrumentQuickstartSteps();
    instrumentDocumentationFeedback();
  });
})();
