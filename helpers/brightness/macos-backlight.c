#include <CoreGraphics/CoreGraphics.h>
#include <dlfcn.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef int (*GetBrightness)(CGDirectDisplayID, float *);
typedef int (*SetBrightness)(CGDirectDisplayID, float);

static CGDirectDisplayID built_in_display(void) {
    uint32_t count = 0;
    if (CGGetActiveDisplayList(0, NULL, &count) != kCGErrorSuccess || count == 0) {
        return kCGNullDirectDisplay;
    }
    CGDirectDisplayID *displays = calloc(count, sizeof(*displays));
    if (!displays) return kCGNullDirectDisplay;

    CGDirectDisplayID built_in = kCGNullDirectDisplay;
    if (CGGetActiveDisplayList(count, displays, &count) == kCGErrorSuccess) {
        for (uint32_t i = 0; i < count; i++) {
            if (CGDisplayIsBuiltin(displays[i])) {
                built_in = displays[i];
                break;
            }
        }
    }
    free(displays);
    return built_in;
}

int main(void) {
    char command[8];
    if (scanf("%7s", command) != 1) return EXIT_FAILURE;

    CGDirectDisplayID display = built_in_display();
    if (display == kCGNullDirectDisplay) {
        fputs("Nu există un ecran integrat activ.\n", stderr);
        return EXIT_FAILURE;
    }

    // DisplayServices controls the hardware backlight on Apple-managed panels.
    void *services = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_LAZY | RTLD_LOCAL);
    GetBrightness get = services ? (GetBrightness)dlsym(services, "DisplayServicesGetBrightness") : NULL;
    SetBrightness set = services ? (SetBrightness)dlsym(services, "DisplayServicesSetBrightness") : NULL;
    if (!get || !set) {
        fputs("Funcțiile de luminozitate DisplayServices nu sunt disponibile pe acest Mac.\n", stderr);
        return EXIT_FAILURE;
    }

    float level;
    if (strcmp(command, "read") == 0) {
        if (get(display, &level) == 0 && isfinite(level) && level >= 0.0f && level <= 1.0f) {
            printf("%.9g\n", (double)level);
            return EXIT_SUCCESS;
        }
        fputs("Nu am putut citi luminozitatea ecranului integrat.\n", stderr);
        return EXIT_FAILURE;
    }
    if (strcmp(command, "write") == 0 && scanf("%f", &level) == 1 && isfinite(level) && level >= 0.2f && level <= 1.0f) {
        if (set(display, level) == 0) return EXIT_SUCCESS;
        fputs("Nu am putut seta luminozitatea ecranului integrat.\n", stderr);
        return EXIT_FAILURE;
    }
    fputs("Comandă de luminozitate invalidă.\n", stderr);
    return EXIT_FAILURE;
}
