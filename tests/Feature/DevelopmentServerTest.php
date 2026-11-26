<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Console\Events\CommandStarting;
use Illuminate\Foundation\Console\ServeCommand;
use Illuminate\Support\Facades\Event;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\NullOutput;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class DevelopmentServerTest extends TestCase
{
    public function test_serve_passes_the_project_upload_limits_to_php(): void
    {
        $previousScanPath = $_ENV['PHP_INI_SCAN_DIR'] ?? null;
        $passthroughVariables = ServeCommand::$passthroughVariables;

        try {
            $_ENV['PHP_INI_SCAN_DIR'] = '';
            Event::dispatch(new CommandStarting('serve', new ArrayInput([]), new NullOutput));

            $this->assertContains('PHP_INI_SCAN_DIR', ServeCommand::$passthroughVariables);
            $this->assertSame(PATH_SEPARATOR.config_path(), $_ENV['PHP_INI_SCAN_DIR']);

            $php = new Process(
                [PHP_BINARY, '-r', 'echo ini_get("upload_max_filesize"), " ", ini_get("post_max_size");'],
                env: ['PHP_INI_SCAN_DIR' => $_ENV['PHP_INI_SCAN_DIR']],
            );

            $this->assertSame('12M 16M', $php->mustRun()->getOutput());
        } finally {
            ServeCommand::$passthroughVariables = $passthroughVariables;
            if ($previousScanPath === null) {
                unset($_ENV['PHP_INI_SCAN_DIR']);
            } else {
                $_ENV['PHP_INI_SCAN_DIR'] = $previousScanPath;
            }
        }
    }
}
